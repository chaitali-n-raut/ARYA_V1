import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSemesterGrades } from './profileValidation';

test('semester rows remain sparse and are sorted by entered semester',()=>{
  assert.deepEqual(normalizeSemesterGrades([{semester:2,sgpa:8},{semester:1,sgpa:7.8}]),[{semester:1,sgpa:7.8},{semester:2,sgpa:8}]);
  assert.deepEqual(normalizeSemesterGrades([]),[]);
});

test('legacy semester labels normalize without adding rows',()=>{
  assert.deepEqual(normalizeSemesterGrades([{sem:'Sem 4',sgpa:8.1}]),[{semester:4,sgpa:8.1}]);
});

test('invalid, out-of-range, and duplicate semester records are rejected',()=>{
  assert.throws(()=>normalizeSemesterGrades([{semester:0,sgpa:8}]),/semester must be an integer/);
  assert.throws(()=>normalizeSemesterGrades([{semester:1.5,sgpa:8}]),/semester must be an integer/);
  assert.throws(()=>normalizeSemesterGrades([{semester:1,sgpa:10.1}]),/SGPA must be between/);
  assert.throws(()=>normalizeSemesterGrades([{semester:1,sgpa:7},{semester:1,sgpa:8}]),/recorded more than once/);
});
