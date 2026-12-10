const storageKey = 'ai-novel-factory:workflow:v1';
const boxes = [...document.querySelectorAll('input[data-step]')];
const panel = document.getElementById('progress-panel');
const label = document.getElementById('progress-label');
const bar = document.getElementById('progress-bar');

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function update(save) {
  const checked = boxes.filter((box) => box.checked).map((box) => box.dataset.step);
  let transient = false;
  if (save) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(checked));
    } catch {
      transient = true;
    }
  }
  bar.value = checked.length;
  label.textContent = `已勾選 ${checked.length} / ${boxes.length} 步${transient ? '（無法儲存，僅保留在本頁）' : ''}`;
}

const saved = load();
for (const box of boxes) {
  box.checked = saved.includes(box.dataset.step);
  box.closest('label').hidden = false;
  box.addEventListener('change', () => update(true));
}
panel.hidden = false;
update(false);
