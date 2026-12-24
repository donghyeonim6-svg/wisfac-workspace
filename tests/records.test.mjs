//LIM_20261223 : 문서 유형, 애매한 장비 매칭, 미상 원인, 알람 오탐 회귀 테스트
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {categories,documentType} from '../lib/trade.mjs';
import {extractRecord,recordKeywords} from '../lib/records.mjs';
const devices=[{model:'IIM-3010H',serial:'WF-001',customer:'우진FA',id:'a'},{model:'IIM-3010H',serial:'WF-002',customer:'서울FA',id:'b'}];
test('거래 문서와 단순 견적 요청 구분',()=>{
 assert.deepEqual(categories('견적서 요청합니다.\n견적서 부탁드려요.'),[]);
 assert.deepEqual(categories('견적 금액 200,000원\n발주번호 A136'),['견적서','발주서']);
 assert.deepEqual(categories('Quotation\nPurchase order PO-055'),['견적서','발주서']);
 assert.equal(documentType('장비_견적서.xlsx'),'견적서');
 assert.equal(documentType('PO-20261223.pdf'),'발주서');
 assert.equal(documentType('발주서.pdf.exe'),'');
 assert.equal(documentType('견적서_발주서.docx'),'');
 assert.equal(documentType('image001.png'),'');
});
test('동일 모델의 복수 납품 구분 및 불확실한 경우 미연결',()=>{
 assert.equal(extractRecord('IIM-3010H 고장',devices).device,'');
 assert.equal(extractRecord('우진FA IIM-3010H 고장',devices).device,'a');
 assert.equal(extractRecord('WF-002 진공 불량',devices).device,'b');
 assert.equal(extractRecord('WF-002 WF-001 진공 불량',devices).device,'');
 assert.equal(extractRecord('서울FA IIM-3010H S/N: WF-900 오류',devices).device,'');
});
test('알람 코드와 조치 분리, 없는 원인은 공란 유지',()=>{
 const p=extractRecord('제목: e96a40d0-2a62-4198-b21d-5e7cb3d8761d\nIIM-3010H E103 정지\n조치: 센서 교체\n후속: 재점검 예정').data;
 assert.equal(p.code,'E103');assert.equal(p.cause,'');assert.equal(p.action,'센서 교체');assert.equal(p.next,'재점검 예정');
 assert.equal(recordKeywords('IIM-3010H 고장 이력 보여줘'),'IIM-3010H');
});
