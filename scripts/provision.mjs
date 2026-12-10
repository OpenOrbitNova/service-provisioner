import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const VALID_TYPES = new Set(['frontend', 'backend', 'empty_repo']);

/**
 * Resolves UAT and Production URLs from an optional domain/prefix and base domain.
 */
export function resolveDomains(containerName, rawDomain, baseDomain = 'wormlabs.in') {
  const cleanBase = baseDomain.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');

  if (!rawDomain || !String(rawDomain).trim()) {
    return {
      uatDomain: `https://${containerName}-uat.${cleanBase}`,
      prodDomain: `https://${containerName}.${cleanBase}`,
    };
  }

  const normalized = String(rawDomain).trim().replace(/\/+$/, '');
  const host = normalized.replace(/^https?:\/\//i, '');

  if (!host.includes('.')) {
    const cleanPrefix = host.replace(/-uat$/i, '');
    return {
      uatDomain: `https://${cleanPrefix}-uat.${cleanBase}`,
      prodDomain: `https://${cleanPrefix}.${cleanBase}`,
    };
  }

  const firstDot = host.indexOf('.');
  const firstLabel = host.slice(0, firstDot).replace(/-uat$/i, '');
  const restDomain = host.slice(firstDot + 1);
  return {
    uatDomain: `https://${firstLabel}-uat.${restDomain}`,
    prodDomain: `https://${firstLabel}.${restDomain}`,
  };
}

/**
 * Parses and validates a service config file (.yaml, .yml, or .json).
 */
export function parseAndValidateConfig(rawContent, filePath, baseDomain = 'wormlabs.in') {
  let parsed;
  if (filePath.endsWith('.json')) {
    parsed = JSON.parse(rawContent);
  } else {
    parsed = yaml.load(rawContent);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Invalid config in ${filePath}: expected a key/value object.`);
  }

  const rawName = parsed.container_name;
  if (!rawName || typeof rawName !== 'string') {
    throw new Error(`Missing required 'container_name' in ${filePath}.`);
  }

  const containerName = rawName.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,98}[a-z0-9]?$/.test(containerName)) {
    throw new Error(
      `Invalid container_name '${rawName}' in ${filePath}. Use lowercase letters, digits, and hyphens only.`,
    );
  }

  const rawType = parsed.container_type ? String(parsed.container_type).trim().toLowerCase() : 'empty_repo';
  if (!VALID_TYPES.has(rawType)) {
    throw new Error(
      `Invalid container_type '${parsed.container_type}' in ${filePath}. Expected frontend, backend, or empty_repo.`,
    );
  }

  const { uatDomain, prodDomain } = resolveDomains(containerName, parsed.domain, baseDomain);

  return {
    containerName,
    containerType: rawType,
    uatDomain,
    prodDomain,
  };
}

/**
 * Recursively copies a template directory into targetDir, substituting placeholders
 * in both filenames and file contents.
 */
export function renderTemplateTree(templateDir, targetDir, replacements) {
  const entries = fs.readdirSync(templateDir, { withFileTypes: true });
  fs.mkdirSync(targetDir, { recursive: true });

  for (const entry of entries) {
    let destName = entry.name;
    for (const [token, value] of Object.entries(replacements)) {
      destName = destName.split(token).join(value);
    }

    const srcPath = path.join(templateDir, entry.name);
    const destPath = path.join(targetDir, destName);

    if (entry.isDirectory()) {
      renderTemplateTree(srcPath, destPath, replacements);
    } else {
      let content = fs.readFileSync(srcPath, 'utf8');
      for (const [token, value] of Object.entries(replacements)) {
        content = content.split(token).join(value);
      }
      fs.writeFileSync(destPath, content, 'utf8');
    }
  }
}

async function githubRequest(token, method, apiPath, body) {
  const res = await fetch(`https://api.github.com${apiPath}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, ok: res.ok, data: json, raw: text };
}

async function coolifyRequest(baseUrl, token, method, apiPath, body) {
  const url = `${baseUrl.replace(/\/+$/, '')}/api/v1${apiPath}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) {
    throw new Error(`Coolify ${method} ${apiPath} failed (HTTP ${res.status}): ${text}`);
  }
  return json;
}

/**
 * Initializes local git branches in the required lineage:
 * master (.github + .gitignore) -> Release -> Development -> feature/initial-deployment (all code).
 */
export function initLocalRepoBranches(repoDir, { containerName, containerType }) {
  const gitEnv = {
    ...process.env,
    GIT_AUTHOR_NAME: 'OpenOrbitNova Provisioner',
    GIT_AUTHOR_EMAIL: 'provisioner@openorbitnova.local',
    GIT_COMMITTER_NAME: 'OpenOrbitNova Provisioner',
    GIT_COMMITTER_EMAIL: 'provisioner@openorbitnova.local',
  };

  const runGit = (args) => execFileSync('git', ['-C', repoDir, ...args], { env: gitEnv, stdio: 'pipe' });

  runGit(['init', '-b', 'master']);
  runGit(['add', '.github']);
  if (fs.existsSync(path.join(repoDir, '.gitignore'))) {
    runGit(['add', '.gitignore']);
  }
  runGit(['commit', '-m', 'chore: initialize master with CI/CD workflows']);

  runGit(['checkout', '-b', 'Release']);
  runGit(['checkout', '-b', 'Development']);
  runGit(['checkout', '-b', 'feature/initial-deployment']);

  runGit(['add', '-A']);
  const statusOut = execFileSync('git', ['-C', repoDir, 'status', '--porcelain'], {
    env: gitEnv,
    encoding: 'utf8',
  });
  if (statusOut.trim()) {
    runGit(['commit', '-m', `feat: add initial ${containerName} (${containerType}) scaffold`]);
  }

  return runGit;
}

async function ensureGitHubRepoAndBranches({ org, ghToken, config }) {
  const { containerName, containerType, uatDomain, prodDomain } = config;
  const repoCheck = await githubRequest(ghToken, 'GET', `/repos/${org}/${containerName}`);

  if (repoCheck.status === 404) {
    const created = await githubRequest(ghToken, 'POST', `/orgs/${org}/repos`, {
      name: containerName,
      description: `Automated ${containerType} service provisioned by service-provisioner`,
      private: false,
      auto_init: false,
    });
    if (!created.ok) {
      throw new Error(`Failed to create GitHub repo ${org}/${containerName}: ${created.raw}`);
    }
    console.log(`Created GitHub repository ${org}/${containerName}`);
  } else if (!repoCheck.ok) {
    throw new Error(`Failed to inspect GitHub repo ${org}/${containerName}: ${repoCheck.raw}`);
  } else {
    console.log(`GitHub repository ${org}/${containerName} already exists.`);
  }

  const remoteUrl = `https://x-access-token:${ghToken}@github.com/${org}/${containerName}.git`;
  const lsRemote = execFileSync('git', ['ls-remote', '--heads', remoteUrl], { encoding: 'utf8' });

  if (!lsRemote.trim()) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `prov-${containerName}-`));
    try {
      const templateDir = path.join(REPO_ROOT, 'templates', containerType);
      renderTemplateTree(templateDir, tmpDir, {
        __CONTAINER_NAME__: containerName,
        __UAT_DOMAIN__: uatDomain,
        __PROD_DOMAIN__: prodDomain,
      });

      const runGit = initLocalRepoBranches(tmpDir, { containerName, containerType });
      runGit(['remote', 'add', 'origin', remoteUrl]);
      // Push master first so GitHub immediately sets master as HEAD / default branch
      runGit(['push', '-u', 'origin', 'master']);
      runGit(['push', '-u', 'origin', 'Release', 'Development', 'feature/initial-deployment']);
      console.log(`Pushed initial branches (master -> Release -> Development -> feature/initial-deployment) to ${org}/${containerName}`);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  } else {
    console.log(`Branches already exist on ${org}/${containerName}; skipping initial push.`);
  }

  // Ensure default branch is master before protecting
  await githubRequest(ghToken, 'PATCH', `/repos/${org}/${containerName}`, {
    default_branch: 'master',
  });

  // Apply branch protection rulesets idempotently
  const rulesetsRes = await githubRequest(ghToken, 'GET', `/repos/${org}/${containerName}/rulesets`);
  if (!rulesetsRes.ok) {
    throw new Error(`Failed to list rulesets on ${org}/${containerName}: ${rulesetsRes.raw}`);
  }
  const existingNames = new Set((rulesetsRes.data || []).map((r) => r.name));

  const devRuleset = {
    name: 'Protect Development Branches',
    target: 'branch',
    enforcement: 'active',
    bypass_actors: [],
    conditions: {
      ref_name: {
        include: [
          'refs/heads/Development',
          'refs/heads/Development-*',
          'refs/heads/development',
          'refs/heads/development-*',
        ],
        exclude: [],
      },
    },
    rules: [
      { type: 'deletion' },
      { type: 'non_fast_forward' },
      {
        type: 'pull_request',
        parameters: {
          required_approving_review_count: 0,
          dismiss_stale_reviews_on_push: false,
          require_code_owner_review: false,
          require_last_push_approval: false,
          required_review_thread_resolution: false,
        },
      },
    ],
  };

  const releaseMasterRuleset = {
    name: 'Protect Release & Master Branches',
    target: 'branch',
    enforcement: 'active',
    bypass_actors: [],
    conditions: {
      ref_name: {
        include: ['refs/heads/Release', 'refs/heads/Release-*', 'refs/heads/master'],
        exclude: [],
      },
    },
    rules: [
      { type: 'deletion' },
      { type: 'non_fast_forward' },
      {
        type: 'pull_request',
        parameters: {
          required_approving_review_count: 0,
          dismiss_stale_reviews_on_push: false,
          require_code_owner_review: false,
          require_last_push_approval: false,
          required_review_thread_resolution: false,
        },
      },
      {
        type: 'required_status_checks',
        parameters: {
          strict_required_status_checks_policy: false,
          do_not_enforce_on_create: true,
          required_status_checks: [
            { context: 'PR Checks / Branch Flow Policy', integration_id: 15368 },
            { context: 'PR Checks / Test & Build', integration_id: 15368 },
          ],
        },
      },
    ],
  };

  for (const rs of [devRuleset, releaseMasterRuleset]) {
    if (!existingNames.has(rs.name)) {
      const createdRs = await githubRequest(ghToken, 'POST', `/repos/${org}/${containerName}/rulesets`, rs);
      if (!createdRs.ok) {
        throw new Error(`Failed to create ruleset '${rs.name}' on ${org}/${containerName}: ${createdRs.raw}`);
      }
      console.log(`Created ruleset '${rs.name}' on ${org}/${containerName}`);
    }
  }
}

async function ensureCoolifyApp({ coolifyBaseUrl, coolifyAdminToken, org, config }) {
  const { containerName, uatDomain } = config;
  const targetProjectName = (process.env.COOLIFY_UAT_PROJECT_NAME || 'UAT').trim();

  const servers = await coolifyRequest(coolifyBaseUrl, coolifyAdminToken, 'GET', '/servers');
  if (!Array.isArray(servers) || servers.length === 0) {
    throw new Error('No servers found in Coolify.');
  }
  const serverUuid = process.env.COOLIFY_SERVER_UUID || servers[0].uuid;

  const projects = await coolifyRequest(coolifyBaseUrl, coolifyAdminToken, 'GET', '/projects');
  let project = Array.isArray(projects)
    ? projects.find((p) => p.name?.toLowerCase() === targetProjectName.toLowerCase())
    : null;

  if (!project) {
    project = await coolifyRequest(coolifyBaseUrl, coolifyAdminToken, 'POST', '/projects', {
      name: targetProjectName,
      description: 'UAT environment services',
    });
    console.log(`Created Coolify project '${targetProjectName}' (${project.uuid})`);
  } else {
    console.log(`Using existing Coolify project '${project.name}' (${project.uuid})`);
  }

  const projectDetails = await coolifyRequest(
    coolifyBaseUrl,
    coolifyAdminToken,
    'GET',
    `/projects/${project.uuid}`,
  );
  const envs = Array.isArray(projectDetails?.environments) ? projectDetails.environments : [];
  let environmentName = envs.find((e) => e.name?.toLowerCase() === 'uat')?.name || envs[0]?.name;

  if (!environmentName) {
    await coolifyRequest(coolifyBaseUrl, coolifyAdminToken, 'POST', `/projects/${project.uuid}/environments`, {
      name: 'uat',
    });
    environmentName = 'uat';
    console.log(`Created 'uat' environment in Coolify project '${project.name || targetProjectName}'`);
  }

  const appName = containerName;
  const apps = await coolifyRequest(coolifyBaseUrl, coolifyAdminToken, 'GET', '/applications');
  let app = Array.isArray(apps) ? apps.find((a) => a.name === appName) : null;

  if (!app) {
    app = await coolifyRequest(coolifyBaseUrl, coolifyAdminToken, 'POST', '/applications/dockerimage', {
      project_uuid: project.uuid,
      server_uuid: serverUuid,
      environment_name: environmentName,
      docker_registry_image_name: `ghcr.io/${org.toLowerCase()}/${containerName}`,
      docker_registry_image_tag: 'uat',
      ports_exposes: '80',
      name: appName,
      domains: uatDomain,
    });
    console.log(`Created Coolify app '${appName}' (${app.uuid}) in project '${project.name || targetProjectName}'`);
  } else {
    console.log(`Coolify app '${appName}' already exists (${app.uuid})`);
  }

  await coolifyRequest(coolifyBaseUrl, coolifyAdminToken, 'PATCH', `/applications/${app.uuid}`, {
    health_check_enabled: true,
    health_check_path: '/health',
    health_check_host: '127.0.0.1',
    health_check_port: '80',
    health_check_method: 'GET',
    health_check_return_code: 200,
  });
  console.log(`Configured /health check on Coolify app '${appName}'`);

  const cleanCoolifyBase = coolifyBaseUrl.replace(/\/+$/, '');
  return {
    appUuid: app.uuid,
    webhookUrl: `${cleanCoolifyBase}/api/v1/deploy?uuid=${app.uuid}&force=false`,
  };
}

function setGitHubSecrets({ org, ghToken, containerName, webhookUrl, coolifyDeployToken }) {
  const env = { ...process.env, GH_TOKEN: ghToken };
  const secrets = {
    COOLIFY_UAT_WEBHOOK_URL: webhookUrl,
    COOLIFY_API_TOKEN: coolifyDeployToken,
  };

  for (const [name, value] of Object.entries(secrets)) {
    execFileSync('gh', ['secret', 'set', name, '--repo', `${org}/${containerName}`], {
      env,
      input: value,
      stdio: ['pipe', 'inherit', 'inherit'],
    });
    console.log(`Set secret '${name}' on ${org}/${containerName}`);
  }
}

function discoverAllServiceFiles() {
  const files = [];
  if (fs.existsSync(path.join(REPO_ROOT, 'service.yaml'))) {
    files.push('service.yaml');
  }
  const servicesDir = path.join(REPO_ROOT, 'services');
  if (fs.existsSync(servicesDir)) {
    for (const f of fs.readdirSync(servicesDir)) {
      if (!f.startsWith('_') && /\.(ya?ml|json)$/i.test(f)) {
        files.push(path.join('services', f));
      }
    }
  }
  return files;
}

async function main() {
  const args = process.argv.slice(2);
  const validateOnly = args.includes('--validate-only');
  const fileArgs = args.filter((a) => !a.startsWith('--'));
  const baseDomain = process.env.BASE_DOMAIN || 'wormlabs.in';

  const targetFiles = fileArgs.length > 0 ? fileArgs : discoverAllServiceFiles();
  const validFiles = targetFiles.filter((f) => {
    const base = path.basename(f);
    return !base.startsWith('_') && /\.(ya?ml|json)$/i.test(base);
  });

  if (validFiles.length === 0) {
    console.log('No service configuration files to process.');
    return;
  }

  const configs = validFiles.map((relPath) => {
    const absPath = path.resolve(REPO_ROOT, relPath);
    const content = fs.readFileSync(absPath, 'utf8');
    const cfg = parseAndValidateConfig(content, absPath, baseDomain);
    console.log(`Validated ${relPath}: ${cfg.containerName} (${cfg.containerType}) -> ${cfg.uatDomain}`);
    return cfg;
  });

  if (validateOnly) {
    return;
  }

  const org = process.env.GITHUB_ORG || 'OpenOrbitNova';
  const ghToken = process.env.ORG_GH_TOKEN;
  const coolifyBaseUrl = process.env.COOLIFY_BASE_URL;
  const coolifyAdminToken = process.env.COOLIFY_ADMIN_TOKEN;
  const coolifyDeployToken = process.env.COOLIFY_DEPLOY_TOKEN;

  const missing = [
    ['ORG_GH_TOKEN', ghToken],
    ['COOLIFY_BASE_URL', coolifyBaseUrl],
    ['COOLIFY_ADMIN_TOKEN', coolifyAdminToken],
    ['COOLIFY_DEPLOY_TOKEN', coolifyDeployToken],
  ]
    .filter(([, val]) => !val)
    .map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  }

  for (const config of configs) {
    await ensureGitHubRepoAndBranches({ org, ghToken, config });
    const { webhookUrl } = await ensureCoolifyApp({
      coolifyBaseUrl,
      coolifyAdminToken,
      org,
      config,
    });
    setGitHubSecrets({
      org,
      ghToken,
      containerName: config.containerName,
      webhookUrl,
      coolifyDeployToken,
    });
  }
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isEntrypoint) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
