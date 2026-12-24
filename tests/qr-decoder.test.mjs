//LIM_20261126 : 실제 QR 픽셀과 반전·빈 이미지 인식 검증
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import jsQR from 'jsqr';
const meta=JSON.parse(readFileSync(new URL('./fixtures/qr.json',import.meta.url)));
const pixels=new Uint8ClampedArray(readFileSync(new URL('./fixtures/qr.rgba',import.meta.url)));
test('실제 QR 이미지에서 관리번호를 인식한다',()=>assert.equal(jsQR(pixels,meta.width,meta.height)?.data,meta.code));
test('반전 QR을 인식하고 빈 이미지는 거절한다',()=>{
 const inverse=pixels.map((v,i)=>i%4===3?v:255-v);
 assert.equal(jsQR(inverse,meta.width,meta.height,{inversionAttempts:'attemptBoth'})?.data,meta.code);
 assert.equal(jsQR(new Uint8ClampedArray(pixels.length).fill(255),meta.width,meta.height),null);
});
