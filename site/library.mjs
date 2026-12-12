export const LIMITS = Object.freeze({
  works: 30,
  files: 2000,
  fileBytes: 5 * 1024 * 1024,
  totalBytes: 50 * 1024 * 1024,
});

const collator = new Intl.Collator('zh-Hant', { numeric: true });

export function planImport(files, mode, existing = []) {
  if (mode !== 'collection' && mode !== 'work') {
    throw new Error('無法辨識匯入方式。');
  }
  const groups = new Map();
  const skipped = { hidden: 0, unsupported: 0, outside: 0 };
  let count = existing.reduce((sum, work) => sum + work.files.length, 0);
  let bytes = existing.reduce((sum, work) => sum + work.bytes, 0);
  for (const file of files) {
    const parts = (file.webkitRelativePath || '').split('/');
    if (parts.length < 2 || parts.some((part) => !part.trim() || part === '..' || /[\\\u0000-\u001f\u007f]/u.test(part))) {
      throw new Error('無法確認資料夾路徑，請用上方的資料夾按鈕重新選取。');
    }
    if (parts.some((part) => part.startsWith('.'))) {
      skipped.hidden++;
      continue;
    }
    const folderDepth = mode === 'collection' ? 2 : 1;
    if (parts.length <= folderDepth) {
      skipped.outside++;
      continue;
    }
    if (!/\.(txt|md)$/i.test(parts.at(-1))) {
      skipped.unsupported++;
      continue;
    }
    const name = parts[folderDepth - 1];
    const path = parts.slice(folderDepth).join('/');
    const key = parts.slice(0, folderDepth).join('/');
    if (!groups.has(key)) {
      groups.set(key, { name, files: new Map(), bytes: 0 });
    }
    const group = groups.get(key);
    if (group.files.has(path)) {
      throw new Error(`「${name}」包含重複的檔案路徑。`);
    }
    if (!Number.isSafeInteger(file.size) || file.size < 0 || file.size > LIMITS.fileBytes) {
      throw new Error(`「${path}」超過單檔 5 MiB 上限，或大小無法辨識。`);
    }
    count++;
    bytes += file.size;
    group.bytes += file.size;
    group.files.set(path, { path, file });
  }
  if (groups.size + existing.length > LIMITS.works) {
    throw new Error(`目前有 ${existing.length} 部，這次選了 ${groups.size} 部；上限 ${LIMITS.works} 部。本批未加入。`);
  }
  if (count > LIMITS.files || bytes > LIMITS.totalBytes) {
    throw new Error('參考集最多 2,000 個檔案、合計 50 MiB。本批未加入。');
  }
  const works = [...groups.values()]
    .sort((a, b) => collator.compare(a.name, b.name))
    .map(({ name, files, bytes: workBytes }) => ({
      name, bytes: workBytes, files: [...files.values()].sort((a, b) => collator.compare(a.path, b.path)),
    }));
  return { works, skipped };
}

export async function loadWorks(plan) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const works = [];
  for (const work of plan.works) {
    const loaded = [];
    for (const { file, path } of work.files) {
      let text;
      try {
        text = decoder.decode(await file.arrayBuffer());
      } catch {
        throw new Error(`「${work.name}／${path}」無法讀取為 UTF-8。本批未加入。`);
      }
      if (!text.trim()) {
        throw new Error(`「${work.name}／${path}」沒有文字內容。本批未加入。`);
      }
      loaded.push({ path, text });
    }
    works.push({ name: work.name, bytes: work.bytes, files: loaded });
  }
  return works;
}

export function buildReferenceSet(works) {
  return JSON.stringify({
    schema: 'ai-novel-factory/reference-set@1',
    works: works.map(({ name, files }) => ({ name, files })),
  }, null, 2);
}
