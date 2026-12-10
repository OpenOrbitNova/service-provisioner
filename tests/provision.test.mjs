import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseAndValidateConfig,
  resolveDomains,
  renderTemplateTree,
} from '../scripts/provision.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

test('resolveDomains defaults to <container>-uat.wormlabs.in when domain is omitted', () => {
  const result = resolveDomains('billing-api', undefined, 'wormlabs.in');
  assert.equal(result.uatDomain, 'https://billing-api-uat.wormlabs.in');
  assert.equal(result.prodDomain, 'https://billing-api.wormlabs.in');
});

test('resolveDomains automatically adds -uat to subdomain prefixes without duplicating it', () => {
  const withoutUat = resolveDomains('billing-api', 'pay', 'wormlabs.in');
  assert.equal(withoutUat.uatDomain, 'https://pay-uat.wormlabs.in');
  assert.equal(withoutUat.prodDomain, 'https://pay.wormlabs.in');

  const alreadyUat = resolveDomains('billing-api', 'pay-uat', 'wormlabs.in');
  assert.equal(alreadyUat.uatDomain, 'https://pay-uat.wormlabs.in');
  assert.equal(alreadyUat.prodDomain, 'https://pay.wormlabs.in');
});

test('resolveDomains ensures -uat is present on full domain inputs', () => {
  const noUat = resolveDomains('billing-api', 'https://custom.wormlabs.in/', 'wormlabs.in');
  assert.equal(noUat.uatDomain, 'https://custom-uat.wormlabs.in');
  assert.equal(noUat.prodDomain, 'https://custom.wormlabs.in');

  const withUat = resolveDomains('billing-api', 'https://custom-uat.wormlabs.in/', 'wormlabs.in');
  assert.equal(withUat.uatDomain, 'https://custom-uat.wormlabs.in');
  assert.equal(withUat.prodDomain, 'https://custom.wormlabs.in');
});

test('parseAndValidateConfig defaults container_type to empty_repo and accepts Empty_repo', () => {
  const cfgDefault = parseAndValidateConfig('container_name: sample-svc\n', 'services/sample-svc.yaml');
  assert.equal(cfgDefault.containerName, 'sample-svc');
  assert.equal(cfgDefault.containerType, 'empty_repo');

  const cfgCase = parseAndValidateConfig(
    'container_name: sample-svc\ncontainer_type: Empty_repo\n',
    'services/sample-svc.yaml',
  );
  assert.equal(cfgCase.containerType, 'empty_repo');
});

test('parseAndValidateConfig rejects invalid container_name and container_type', () => {
  assert.throws(
    () => parseAndValidateConfig('container_name: "bad name"\n', 'services/bad.yaml'),
    /Invalid container_name/,
  );
  assert.throws(
    () =>
      parseAndValidateConfig(
        'container_name: good-name\ncontainer_type: mobile\n',
        'services/bad.yaml',
      ),
    /Invalid container_type/,
  );
});

test('renderTemplateTree substitutes placeholders in filenames and contents for backend template', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-test-'));
  try {
    renderTemplateTree(path.join(REPO_ROOT, 'templates', 'backend'), tmpDir, {
      __CONTAINER_NAME__: 'orders-api',
      __UAT_DOMAIN__: 'https://orders-api-uat.wormlabs.in',
      __PROD_DOMAIN__: 'https://orders-api.wormlabs.in',
    });

    assert.ok(fs.existsSync(path.join(tmpDir, 'orders-api-uat.env')));
    assert.ok(fs.existsSync(path.join(tmpDir, 'orders-api-prod.env')));
    const uatEnv = fs.readFileSync(path.join(tmpDir, 'orders-api-uat.env'), 'utf8');
    assert.match(uatEnv, /PORT=80/);
    assert.match(uatEnv, /PUBLIC_URL=https:\/\/orders-api-uat\.wormlabs\.in/);
    const dockerfile = fs.readFileSync(path.join(tmpDir, 'Dockerfile'), 'utf8');
    assert.match(dockerfile, /ENV_FILE=orders-api-uat\.env/);
    assert.match(dockerfile, /EXPOSE 80/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
