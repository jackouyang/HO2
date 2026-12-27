import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { profileLabel, stageLabel } from '../core-labels.mjs';

describe('profileLabel', () => {
  it('512K DFlash2', () => {
    assert.equal(profileLabel({ model: 'X-A2B', preset: 'dflash2', context: 524288 }), 'X · DFlash2 · 512K');
  });
  it('1M DFlash2', () => {
    assert.equal(profileLabel({ model: 'X-A2B', preset: 'dflash2', context: 1048576 }), 'X · DFlash2 · 1M');
  });
  it('Q3K', () => {
    assert.equal(profileLabel({ model: 'X-Q3_K', context: 131072 }), 'X-Q3_K · 128K');
  });
  it('MTP', () => {
    assert.equal(profileLabel({ model: 'X', preset: 'mtp', context: 262144 }), 'X · MTP · 256K');
  });
  it('vision', () => {
    assert.equal(profileLabel({ model: 'X', context: 131072, vision: true }), 'X · 128K · 视觉');
  });
});

describe('stageLabel', () => {
  it('known stages', () => {
    assert.equal(stageLabel('process-check'), '检查现有进程和模型文件');
    assert.equal(stageLabel('loading-model-data'), '加载模型');
    assert.equal(stageLabel('loading-vision'), '加载视觉组件');
  });
  it('unknown safe fallback', () => {
    assert.equal(stageLabel('custom'), '加载模型');
  });
});
