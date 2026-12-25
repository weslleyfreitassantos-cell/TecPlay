const test = require('node:test');
const assert = require('node:assert/strict');
const { gradleTaskProgress } = require('../src/android-build-worker');
test('progresso Gradle cresce por tarefas e reserva a finalização', () => {
  assert.equal(gradleTaskProgress(0), 28);
  let previous = 28;
  for (let count = 1; count < 500; count++) {
    const current = gradleTaskProgress(count);
    assert.ok(current >= previous && current <= 68);
    previous = current;
  }
  assert.equal(previous, 68);
});
