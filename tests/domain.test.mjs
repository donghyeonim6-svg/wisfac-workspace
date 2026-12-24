//LIM_20261224 : 인계용 개발 사본의 예시 담당자 이름을 가명으로 치환
//LIM_20261125 : 재고 보존·중복 실행·입력 검증·대화 명령 회귀 테스트
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {project} from '../lib/access.mjs';
import {initialState,applyCommand,interpret,today,teams,teamRoster} from '../lib/domain.mjs';
const command=(type,payload,requestId='test-1')=>({type,payload,requestId});
test('재고보다 많은 출고는 차단되고 원본이 유지된다',()=>{const s=initialState();assert.throws(()=>applyCommand(s,command('inventory.move',{id:'part-1',kind:'출고',qty:25,note:'검증'}),'tester'));assert.equal(s.inventory[0].qty,24);assert.equal(s.audit.length,0);});
test('부분 위치 이동은 총수량을 보존하고 전후 이력을 남긴다',()=>{const s=initialState();const r=applyCommand(s,command('inventory.move',{id:'part-1',kind:'이동',qty:4,location:'세종2클린룸',note:'현장 배정'}),'tester').state;assert.equal(r.inventory.filter(x=>x.code==='WF-PT-001').reduce((n,x)=>n+x.qty,0),24);assert.equal(r.inventory[0].qty,20);assert.equal(r.audit[0].before.qty,24);assert.equal(r.audit[0].after.to.qty,4);});
test('동일 요청 재전송은 재고를 중복 증가시키지 않는다',()=>{const c=command('inventory.move',{id:'part-1',kind:'입고',qty:5,note:'입고'});const r=applyCommand(initialState(),c,'tester');const again=applyCommand(r.state,c,'tester');assert.equal(again.state.inventory[0].qty,29);assert.equal(again.duplicate,true);assert.equal(again.state.audit.length,1);});
test('잘못된 수량과 날짜, 담당 팀은 거절한다',()=>{for(const qty of [-1,0,1.2,Infinity])assert.throws(()=>applyCommand(initialState(),command('inventory.move',{id:'part-1',kind:'입고',qty,note:'입고'}),'tester'));assert.throws(()=>applyCommand(initialState(),command('task.create',{title:'테스트',team:'SW팀',owner:'담당자04',due:today()}),'tester'));assert.throws(()=>applyCommand(initialState(),command('event.create',{title:'출장',team:'SW팀',owner:'담당자09',date:'2026-02-30'}),'tester'));});
test('메신저에서 만든 업무는 원문 출처를 보존한다',()=>{const r=applyCommand(initialState(),command('task.create',{title:'현장 점검',team:'SW팀',owner:'담당자09',due:today(),source:'메신저 msg-1'}),'tester').state;assert.equal(r.tasks[0].source,'메신저 msg-1');assert.equal(r.audit[0].source,'메신저 msg-1');assert.equal(r.tasks[0].progress,0);});
test('완료 진척은 상태와 집계에 반영된다',()=>{const r=applyCommand(initialState(),command('task.progress',{id:'task-1',progress:100}),'tester').state;assert.equal(r.tasks[0].status,'완료');assert.match(interpret('SETUP팀 분석',r).answer,/완료 1건/);});
//LIM_20261224 : 분리된 팀만 배정할 수 있고 예전 명부가 통합 팀을 되살리지 않는지 확인
test('생산팀과 CS팀만 남기고 통합 팀 배정과 대화 전송을 거부한다',()=>{
 const old='생산/CS팀';
 const s={...initialState(),roster:{[old]:['생산 담당','CS 담당']}};
 assert(!Object.hasOwn(teams,old));
 assert.deepEqual(teams['생산팀'],['담당자06']);
 assert.deepEqual(teams['CS팀'],['담당자07']);
 assert(!Object.hasOwn(teamRoster(s.roster),old));
 assert(!Object.hasOwn(project(s,{permissions:{tasks:1}}).roster,old));
 assert.deepEqual(s.roster[old],['생산 담당','CS 담당']);
 const payload={title:'확인',team:old,owner:'생산 담당',date:today(),due:today()};
 for(const type of ['task.create','event.create'])assert.throws(()=>applyCommand(s,command(type,payload),'tester'),/팀과 담당자/);
 assert.throws(()=>applyCommand(s,command('message.send',{room:old,text:'확인'}),'tester'),/대화방/);
 for(const [team,owner] of [['생산팀','생산 담당'],['CS팀','CS 담당']]){
  assert.deepEqual(teamRoster(s.roster)[team],s.roster[old]);
  const args={...payload,team,owner};
  assert.equal(applyCommand(s,command('task.create',args),'tester').state.tasks[0].team,team);
  assert.equal(applyCommand(s,command('event.create',args),'tester').state.events.at(-1).team,team);
  assert.equal(applyCommand(s,command('message.send',{room:team,text:'확인'}),'tester').state.messages.at(-1).room,team);
 }
});
test('이미 분리된 명부를 이전 팀 데이터로 덮어쓰지 않는다',()=>{
 const roster={'생산/CS팀':['이전 담당'],'생산팀':['생산 담당'],'CS팀':['CS 담당']};
 assert.deepEqual(teamRoster(roster)['생산팀'],['생산 담당']);
 assert.deepEqual(teamRoster(roster)['CS팀'],['CS 담당']);
});
test('대화로 만든 입고는 즉시 저장하지 않고 초안만 반환한다',()=>{const s=initialState();const result=interpret('진공 센서 5개 입고해줘',s);assert.equal(result.draft.type,'inventory.move');assert.equal(result.draft.payload.qty,5);assert.equal(s.inventory[0].qty,24);});
test('같은 품목이 여러 위치이면 위치를 명확히 물어본다',()=>{const s=initialState();s.inventory.push({...s.inventory[0],id:'another',location:'세종1클린룸'});const r=interpret('진공 센서 5개 입고해줘',s);assert.equal(r.draft,undefined);assert.match(r.answer,/보관 위치/);});
