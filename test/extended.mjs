import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { test, after } from 'node:test'
import { JSDOM } from 'jsdom'
import React from 'react'

const dom = new JSDOM('')
globalThis.DOMParser = dom.window.DOMParser
// Expose the real API factory only in the test copy of the self-contained entry.
const source = readFileSync(new URL('../main.js', import.meta.url), 'utf8').replace(
  "  const label = () => t('SVN 管理面板')", "  ctx.testApi = makeApi; ctx.testOperations = operations;\n  const label = () => t('SVN 管理面板')")
const temp = realpathSync(mkdtempSync(tmpdir() + '/ccgui-svn-extended-'))
writeFileSync(temp + '/test-main.mjs', source)
const { default: activate } = await import(pathToFileURL(temp + '/test-main.mjs'))
after(() => { dom.window.close(); rmSync(temp, { recursive: true, force: true }) })
const run = (...args) => execFileSync('svn', args, { encoding: 'utf8', env: { ...process.env, LC_ALL: 'en_US.UTF-8' } })
const wcName = process.platform === 'win32' ? 'space dir@wc' : '中文 空格@wc'
const unselected = process.platform === 'win32' ? 'unselected.txt' : '未选.txt'
const optionName = process.platform === 'win32' ? '-option.txt' : '-选项.txt'
const propertyValue = process.platform === 'win32' ? 'text\n--value' : '中文\n--value'
const calls = []
let failure
const ctx = {
  react: React, theme: { injectCss() {} }, i18n: { addBundle() {} }, host: { locale: 'zh-CN' },
  ui: { registerCenterTab() {}, registerSidebarNav() {} },
  workspaces: { async add(path) { calls.push({ registered: path }) } },
  bridge: { async invoke(action, options) {
    calls.push(options)
    assert.equal(action, 'plugin_exec_run')
    if (failure) return failure(options)
    try { return { code: 0, stdout: execFileSync(options.bin, options.args, { encoding: 'utf8', env: { ...process.env, ...options.env } }), stderr: '' } }
    catch (error) { return { code: error.status, stdout: String(error.stdout || ''), stderr: String(error.stderr || '') } }
  } },
}
activate(ctx)

test('真实仓库：检出、特殊路径、提交隔离、属性、忽略、分支、合并与锁', async () => {
  execFileSync('svnadmin', ['create', temp + '/repo'])
  const repo = pathToFileURL(temp + '/repo').href
  run('mkdir', '-m', 'layout', repo + '/trunk', repo + '/branches')
  const wc = temp + '/' + wcName
  const api = ctx.testApi(wc)
  await api('/checkout', { url: repo + '/trunk', directory: wc, revision: 'HEAD' })
  assert.ok(calls.some((item) => item.registered === wc))
  await api('/state')
  const ignoredName = process.platform === 'win32' ? 'x[1].tmp' : 'x[1]*?.tmp'
  const names = ['a@b.txt', optionName, unselected, 'binary.dat']
  for (const name of names) writeFileSync(wc + '/' + name, name === 'binary.dat' ? Buffer.from([0, 1, 255]) : 'base\n')
  mkdirSync(wc + '/newdir')
  writeFileSync(wc + '/newdir/child', 'child\n')
  await api('/add', { wc, paths: [...names, 'newdir'] })
  // All parent and descendant paths are explicit under --depth empty.
  await api('/commit', { wc, paths: [...names, 'newdir', 'newdir/child'], message: 'real initial commit' })
  writeFileSync(wc + '/a@b.txt', 'changed\n')
  writeFileSync(wc + '/' + unselected, 'keep local\n')
  assert.match((await api('/diff', { wc, path: 'a@b.txt' })).diff, /changed/)
  await api('/commit', { wc, paths: ['a@b.txt'], message: 'selected only' })
  assert.equal(run('cat', repo + '/trunk/' + encodeURIComponent(unselected)), 'base\n')
  assert.equal(readFileSync(wc + '/' + unselected, 'utf8'), 'keep local\n')
  await api('/property-set', { wc, path: '.', name: 'svn:ignore', value: 'old\n' })
  writeFileSync(wc + '/' + ignoredName, 'ignore')
  await api('/ignore', { wc, path: ignoredName })
  assert.match((await api('/properties', { wc, path: '.' }))[0].value, /old/)
  assert.ok((await api('/status', { wc, ignored: true })).entries.some((item) => item.path === ignoredName && item.item === 'ignored'))
  await api('/property-set', { wc, path: '.', name: 'svn:ignore', value: 'old\n' })
  assert.ok((await api('/status', { wc, ignored: true })).entries.some((item) => item.path === ignoredName && item.item === 'unversioned'))
  await api('/property-set', { wc, path: '.', name: 'svn:ignore', value: '*.tmp\n' })
  assert.ok((await api('/status', { wc, ignored: true })).entries.some((item) => item.item === 'ignored'))
  await api('/property-delete', { wc, path: '.', name: 'svn:ignore' })
  await api('/revert', { wc, paths: [unselected, '.'] })
  await api('/delete', { wc, paths: ['newdir'] })
  await api('/commit', { wc, paths: ['newdir'], message: 'delete directory' })
  assert.throws(() => run('info', repo + '/trunk/newdir'))
  await api('/property-set', { wc, path: 'a@b.txt', name: 'custom:test', value: propertyValue })
  await api('/commit', { wc, paths: ['a@b.txt'], message: 'property' })
  assert.equal(run('propget', '--strict', 'custom:test', repo + '/trunk/a@b.txt@'), propertyValue)
  await api('/copy', { wc, source: '^/trunk', destination: '^/branches/test@tag', revision: 'HEAD', message: 'branch' })
  await assert.rejects(api('/copy', { wc, source: '^/trunk', destination: '^/branches/test@tag', message: 'duplicate' }))
  const peer = temp + '/peer'
  run('checkout', repo + '/branches/test@tag@', peer)
  const before = Number(run('info', '--show-item', 'revision', repo))
  writeFileSync(peer + '/a@b.txt', 'branch content\n')
  run('commit', '-m', 'branch edit', peer)
  const after = Number(run('info', '--show-item', 'revision', repo))
  const range = before + ':' + after
  await assert.rejects(api('/merge', { wc, source: '^/branches/test@tag', range, dryRun: true }), /不支持.*@/)
  const mergeWc = temp + '/merge-wc'
  run('checkout', repo + '/trunk', mergeWc)
  const mergeApi = ctx.testApi(mergeWc)
  await mergeApi('/state')
  await mergeApi('/update', { wc: mergeWc })
  await mergeApi('/merge', { wc: mergeWc, source: '^/branches/test@tag', range, dryRun: true })
  assert.equal(readFileSync(mergeWc + '/a@b.txt', 'utf8'), 'changed\n')
  await mergeApi('/merge', { wc: mergeWc, source: '^/branches/test@tag', range, dryRun: false })
  assert.equal(readFileSync(mergeWc + '/a@b.txt', 'utf8'), 'branch content\n')
  await mergeApi('/revert', { wc: mergeWc, paths: ['a@b.txt', '.'] })
  writeFileSync(wc + '/binary.dat', Buffer.from([0, 2, 254]))
  assert.equal((await api('/diff', { wc, path: 'binary.dat' })).binary, true)
  await api('/revert', { wc, paths: ['binary.dat'] })
  await api('/lock', { wc, path: 'binary.dat' })
  assert.equal((await api('/lock-info', { wc, path: 'binary.dat' })).canUnlock, true)
  await api('/unlock', { wc, path: 'binary.dat' })
  unlinkSync(wc + '/' + ignoredName)
  await api('/switch', { wc, destination: '^/branches/test@tag' })
  assert.equal(run('info', '--show-item', 'relative-url', wc + '@').trim(), '^/branches/test@tag')
  assert.ok(calls.filter((item) => item.args?.[0] === 'commit').every((item) => item.timeoutMs === 300000))
  assert.ok(calls.filter((item) => item.args?.[0] === 'info').every((item) => item.timeoutMs === 60000))
})

test('大输出、认证代理证书与超时错误；日志有界脱敏', async () => {
  const api = ctx.testApi(temp + '/' + wcName)
  await api('/state')
  for (const route of ['/diff', '/status', '/log-detail']) {
    failure = () => ({ code: 0, stdout: 'a'.repeat(65536), stderr: '' })
    await assert.rejects(api(route, { wc: temp + '/' + wcName, revision: 2 }), /64 KiB/)
  }
  failure = () => ({ code: 1, stdout: '', stderr: 'e'.repeat(65536) })
  await assert.rejects(api('/diagnose', { wc: temp }), /64 KiB/)
  for (const [input, expected] of [
    ['E170001 authentication failed', /认证失败/], ['proxy connection refused', /代理配置/],
    ['E170013 E230001 certificate failed', /证书验证失败/], ['timed out after 300000ms', /勿直接重试/],
  ]) {
    failure = () => { throw new Error(input + ' https://alice:password@private.example/repo password=secret token=abc') }
    await assert.rejects(api('/diagnose', { wc: temp }), expected)
  }
  for (let index = 0; index < 105; index++) await assert.rejects(api('/diagnose', { wc: temp }))
  assert.equal(ctx.testOperations.length, 100)
  const serialized = JSON.stringify(ctx.testOperations)
  assert.doesNotMatch(serialized, /alice|private\.example|password=secret|token=abc/)
  failure = undefined
})

// SlikSVN 1.14.5 on the default Windows runner loses non-ACP arguments.
// Keep a real failing probe visible as TODO instead of claiming Unicode parity.
test('真实 SVN 中文命令行参数（Windows 客户端代码页已知限制）', {
  todo: process.platform === 'win32' ? 'SlikSVN 1.14.5 默认 Windows 代码页会丢失中文参数，待 UTF-8 客户端／环境补测' : false,
}, async () => {
  failure = undefined
  const directory = temp + '/中文目录'
  const api = ctx.testApi(directory)
  await api('/checkout', { url: pathToFileURL(temp + '/repo').href + '/trunk', directory })
  await api('/state')
  writeFileSync(directory + '/中文文件.txt', '中文内容\n')
  await api('/add', { wc: directory, paths: ['中文文件.txt'] })
  await api('/commit', { wc: directory, paths: ['中文文件.txt'], message: '中文提交' })
  assert.equal(readFileSync(directory + '/中文文件.txt', 'utf8'), '中文内容\n')
})

test('L-02：真实 SVN 检出目录保留 @ 前空格', {
  todo: false,
}, async () => {
  failure = undefined
  for (const name of ['space @wc', 'space  @wc', 'a@b @wc', 'name@']) {
    const directory = temp + '/' + name
    const api = ctx.testApi(directory)
    await api('/checkout', { url: pathToFileURL(temp + '/repo').href + '/trunk', directory })
    const state = await api('/state')
    assert.equal(state.workingCopies[0].path, directory)
    writeFileSync(directory + '/probe.txt', 'preserve directory name\n')
    await api('/add', { wc: directory, paths: ['probe.txt'] })
    await api('/commit', { wc: directory, paths: ['probe.txt'], message: 'directory round trip' })
    assert.equal(readFileSync(directory + '/probe.txt', 'utf8'), 'preserve directory name\n')
    await api('/delete', { wc: directory, paths: ['probe.txt'] })
    await api('/commit', { wc: directory, paths: ['probe.txt'], message: 'remove probe' })
  }
})

test('回归：POSIX 冒号文件名合法、远端删除后本地历史 fallback @BASE、SlikSVN E720123 双语提示', async () => {
  failure = undefined
  const repo = pathToFileURL(temp + '/repo').href + '/trunk'
  if (process.platform !== 'win32') {
    const colonWc = temp + '/colon-wc'
    const colonApi = ctx.testApi(colonWc)
    await colonApi('/checkout', { url: repo, directory: colonWc })
    await colonApi('/state')
    writeFileSync(colonWc + '/a:b.txt', 'v1\n')
    await colonApi('/add', { wc: colonWc, paths: ['a:b.txt'] })
    await colonApi('/commit', { wc: colonWc, paths: ['a:b.txt'], message: 'add colon file' })
    writeFileSync(colonWc + '/a:b.txt', 'v2\n')
    const diff = await colonApi('/diff', { wc: colonWc, path: 'a:b.txt' })
    assert.match(diff.diff, /\+v2/)
    await assert.rejects(() => colonApi('/diff', { wc: colonWc, path: '../escape.txt' }), /相对路径/)
    await assert.rejects(() => colonApi('/add', { wc: colonWc, paths: ['/abs.txt'] }), /相对路径/)
  }

  const wcA = temp + '/wc-a'
  const wcB = temp + '/wc-b'
  const apiA = ctx.testApi(wcA)
  const apiB = ctx.testApi(wcB)
  await apiA('/checkout', { url: repo, directory: wcA })
  await apiB('/checkout', { url: repo, directory: wcB })
  await apiA('/state')
  await apiB('/state')
  writeFileSync(wcA + '/deleted-remote.txt', 'r1\n')
  await apiA('/add', { wc: wcA, paths: ['deleted-remote.txt'] })
  await apiA('/commit', { wc: wcA, paths: ['deleted-remote.txt'], message: 'create deleted-remote' })
  await apiB('/update', { wc: wcB })
  await apiA('/delete', { wc: wcA, paths: ['deleted-remote.txt'] })
  await apiA('/commit', { wc: wcA, paths: ['deleted-remote.txt'], message: 'delete from head' })
  const log = await apiB('/log', { wc: wcB, path: 'deleted-remote.txt' })
  assert.ok(log.entries.some((entry) => entry.message === 'create deleted-remote'))
  const emptyPage = await apiB('/log', { wc: wcB, path: 'deleted-remote.txt', beforeRev: 1 })
  assert.deepEqual(emptyPage, { entries: [], hasMore: false })

  failure = (options) => {
    if (options.args[0] === 'checkout') {
      return { code: 1, stdout: '', stderr: "svn: E720123: Can't create directory 'C:\\\\temp\\\\????': The filename, directory name, or volume label syntax is incorrect." }
    }
    return { code: 0, stdout: '', stderr: '' }
  }
  await assert.rejects(
    () => apiA('/checkout', { url: repo, directory: 'C:/tmp/中文测试' }),
    (error) => /E720123/.test(error.message) && /SlikSVN/.test(error.message) && /纯英文目录/.test(error.message)
  )
  const prevLocale = ctx.host.locale
  ctx.host.locale = 'en'
  try {
    await assert.rejects(
      () => apiA('/checkout', { url: repo, directory: 'C:/tmp/中文测试' }),
      (error) => /E720123/.test(error.message) && /SlikSVN/.test(error.message) && /ASCII-only directory/.test(error.message)
    )
  } finally {
    ctx.host.locale = prevLocale
    failure = undefined
  }
})

async function fixture(name) {
  const wc = temp + '/' + name
  const repo = pathToFileURL(wc + '-repo').href
  execFileSync('svnadmin', ['create', wc + '-repo'])
  const api = ctx.testApi(wc)
  await api('/checkout', { url: repo, directory: wc })
  await api('/state')
  return { api, wc, repo }
}

test('大工作副本分批读取状态，保留未纳入、忽略和已修改路径', async () => {
  const { api, wc } = await fixture('large')
  writeFileSync(wc + '/tracked', 'old')
  run('add', wc + '/tracked')
  run('commit', '-qm', 'base', wc)
  writeFileSync(wc + '/tracked', 'new')
  writeFileSync(wc + '/skip.tmp', '')
  run('propset', 'svn:ignore', 'skip.tmp', wc)
  const names = Array.from({ length: 500 }, (_, i) => 'file @' + i)
  for (const name of names) writeFileSync(wc + '/' + name, '')
  assert.ok(Buffer.byteLength(run('status', '--xml', wc)) > 65536)
  for (const remote of [false, true]) {
    const { entries, summary } = await api('/status', { wc, ignored: true, remote })
    assert.deepEqual(entries.filter(e => e.item === 'unversioned').map(e => e.path).sort(), names.slice().sort())
    assert.equal(summary.modified, 1)
    assert.equal(summary.ignored, 1)
    assert.equal(summary.props, 1)
  }
})

test('大批已纳入变更分批收集，保留修订与文件名', async () => {
  const { api, wc } = await fixture('modified')
  mkdirSync(wc + '/src')
  const names = Array.from({ length: 250 }, (_, i) => 'src/f @' + i)
  for (const name of names) writeFileSync(wc + '/' + name, 'before')
  run('add', '-q', wc + '/src')
  run('commit', '-qm', 'base', wc)
  for (const name of names) writeFileSync(wc + '/' + name, 'after')
  const start = calls.length
  const { entries } = await api('/status', { wc })
  assert.deepEqual(entries.map(e => e.path).sort(), names.slice().sort())
  assert.ok(entries.every(e => e.item === 'modified' && e.commit.revision === 1))
  assert.ok(calls.slice(start).filter(c => c.args[0] === 'status' && c.args.includes('--depth')).length > 1)
})

test('溯源保留完整作者、缩进、空行和尾随空格', async () => {
  const { api, wc } = await fixture('authors')
  const path = 'source.txt'
  const lines = ['  hello world', '', '\treturn 1  ']
  writeFileSync(wc + '/' + path, lines.join('\n') + '\n')
  run('add', wc + '/' + path)
  run('commit', '--username', 'Alice Smith', '-qm', 'author', wc)
  const result = await api('/blame', { wc, path })
  assert.deepEqual(result.lines, lines.map((text, i) => ({ line: i + 1, revision: 1, author: 'Alice Smith', text })))
})

test('本地文件历史包含后续修改，排除删除后同名重建的文件', async () => {
  const { api, wc, repo } = await fixture('identity')
  const path = 'original.txt'
  const peer = wc + '-peer'
  writeFileSync(wc + '/' + path, 'first')
  run('add', wc + '/' + path)
  run('commit', '-qm', 'original', wc)
  run('checkout', '-q', repo, peer)
  writeFileSync(peer + '/' + path, 'second')
  run('commit', '-qm', 'edit', peer)
  const history = async () => (await api('/log', { wc, path })).entries.map(e => e.message)
  assert.deepEqual(await history(), ['edit', 'original'])
  run('import', '-qm', 'remote only', peer + '/' + path, repo + '/remote.txt')
  const remote = await api('/log', { wc, path: 'remote.txt' })
  assert.equal(remote.entries[0].message, 'remote only')
  run('delete', '-qm', 'delete', repo + '/' + path)
  run('import', '-qm', 'replacement', peer + '/' + path, repo + '/' + path)
  assert.deepEqual(await history(), ['original'])
})
