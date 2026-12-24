//LIM_20261224 : 이관한 담당자 명부로만 배정하고 권한 밖의 사용자에게는 숨김
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyCommand} from '../lib/domain.mjs';
import {project} from '../lib/access.mjs';
test('이전한 담당자 명부가 조회 권한과 신규 업무에 반영됨',()=>{
 const s=initialState();
 s.roster={'SETUP팀':['시험 담당자']};
 assert.equal(project(s,{permissions:{inventory:1}}).roster,undefined);
 assert.deepEqual(project(s,{permissions:{tasks:1}}).roster,s.roster);
 const cmd={type:'task.create',requestId:'test-assign',payload:{team:'SETUP팀',owner:'시험 담당자',title:'인수',due:'2026-12-24'}};
 const result=applyCommand(s,cmd,'담당');
 assert.equal(result.state.tasks[0].owner,'시험 담당자');
 cmd.payload.owner='담당자04';
 assert.throws(()=>applyCommand(s,cmd,'담당'));
});
