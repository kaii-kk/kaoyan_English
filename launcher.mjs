#!/usr/bin/env node
/**
 * 考研英语学习站 - 统一启动器
 * 用法: node launcher.mjs [--no-open]
 */

import { execSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8741;
const URL = `http://localhost:${PORT}`;
const noOpen = process.argv.includes('--no-open');

// ── 终端样式 ──
const c = {
  green:  (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  red:    (s) => `\x1b[31m${s}\x1b[0m`,
  cyan:   (s) => `\x1b[36m${s}\x1b[0m`,
  dim:    (s) => `\x1b[2m${s}\x1b[0m`,
  bold:   (s) => `\x1b[1m${s}\x1b[0m`,
};

const log = {
  step: (n, msg) => console.log(`  ${c.cyan(`[${n}/3]`)} ${msg}`),
  ok:   (msg) => console.log(`  ${c.green('✓')} ${msg}`),
  warn: (msg) => console.log(`  ${c.yellow('⚠')} ${msg}`),
  err:  (msg) => console.error(`  ${c.red('✗')} ${msg}`),
};

// ── 主流程 ──
async function main() {

  // 1. 依赖
  log.step(1, '检查依赖');
  if (!existsSync(join(__dirname, 'server', 'node_modules'))) {
    console.log(`    ${c.dim('安装 server 依赖...')}`);
    execSync('npm install --no-audit --no-fund', { cwd: join(__dirname, 'server'), stdio: 'pipe' });
  }
  log.ok('Server 依赖已就绪');

  // 2. 数据
  if (!existsSync(join(__dirname, 'data', 'papers.json'))) {
    log.warn('未找到真题数据，尝试抓取...');
    if (!existsSync(join(__dirname, 'scraper', 'node_modules'))) {
      execSync('npm install --no-audit --no-fund', { cwd: join(__dirname, 'scraper'), stdio: 'pipe' });
    }
    execSync('node scrape.mjs', { cwd: join(__dirname, 'scraper'), stdio: 'inherit' });
    log.ok('真题数据抓取完成');
  } else {
    log.ok('真题数据已就绪');
  }

  // 3. 启动服务
  log.step(3, '启动服务');
  console.log(`  ${c.green('▸')} ${c.bold(URL)}`);
  console.log(`  ${c.green('▸')} 配置: ${c.bold(URL + '/config.html')}`);
  console.log(`  ${c.dim('─'.repeat(36))}`);
  console.log();

  const server = spawn('node', ['index.js'], {
    cwd: join(__dirname, 'server'),
    stdio: 'inherit',
    env: { ...process.env, PORT: String(PORT) },
  });

  server.on('exit', (code) => process.exit(code || 0));
  const cleanup = () => { server.kill('SIGTERM'); process.exit(); };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  // 4. 打开浏览器
  if (!noOpen) {
    await delay(2000);
    console.log(`  ${c.dim('正在打开浏览器...')}`);
    try {
      if (process.platform === 'win32') {
        execSync(`cmd /c start "" "${URL}"`, { stdio: 'ignore' });
      } else if (process.platform === 'darwin') {
        execSync(`open "${URL}"`, { stdio: 'ignore' });
      } else {
        execSync(`xdg-open "${URL}"`, { stdio: 'ignore' });
      }
      console.log(`  ${c.green('✓')} 浏览器已打开`);
    } catch {
      console.log(`  ${c.yellow('⚠')} 自动打开失败，请手动访问: ${c.bold(URL)}`);
    }
  }
}

main().catch((e) => {
  console.error(`  ${c.red('✗')} ${e.message || e}`);
  process.exit(1);
});
