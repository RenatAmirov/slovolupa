import { AUDIENCES, EXAMPLE_AREAS, readSettings, validExampleAreas } from './settings.js';

async function initialize() {
  const settings = await readSettings();
  const status = document.getElementById('status');
  document.getElementById('extension-id').textContent = chrome.runtime.id;
  const audience = document.getElementById('audience');
  for (const [value, label] of Object.entries(AUDIENCES)) {
    audience.add(new Option(label, value));
  }
  const updateHint = () => {
    document.getElementById('audience-hint').textContent =
      audience.value === 'original' ? 'Только озвучка' : 'Для объяснений';
  };
  audience.addEventListener('change', updateHint);
  const areas = document.getElementById('exampleAreas');
  const areaInputs = new Map();
  for (const [key, label] of Object.entries(EXAMPLE_AREAS)) {
    const row = document.createElement('label');
    row.className = 'example-area';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = settings.exampleAreas.includes(key);
    areaInputs.set(key, input);
    row.append(input, document.createTextNode(label));
    areas.append(row);
    input.addEventListener('change', async () => {
      const selected = validExampleAreas([...areaInputs].filter(([, box]) => box.checked).map(([id]) => id));
      try {
        await chrome.storage.local.set({ exampleAreas: selected });
        settings.exampleAreas = selected;
        status.textContent = 'Настройки сохранены';
      } catch {
        for (const [id, box] of areaInputs) box.checked = settings.exampleAreas.includes(id);
        status.textContent = 'Не удалось сохранить настройки';
      }
    });
  }
  const include = document.getElementById('includeExamples');
  const updateAreas = () => { areas.hidden = !include.checked; };
  include.addEventListener('change', updateAreas);
  for (const key of Object.keys(settings)) {
    if (key === 'exampleAreas') continue;
    const input = document.getElementById(key);
    const property = input.type === 'checkbox' ? 'checked' : 'value';
    input[property] = settings[key];
    input.addEventListener('change', async () => {
      const value = input[property];
      try {
        await chrome.storage.local.set({ [key]: value });
        settings[key] = value;
        status.textContent = 'Настройки сохранены';
      } catch {
        input[property] = settings[key];
        updateHint();
        updateAreas();
        status.textContent = 'Не удалось сохранить настройки';
      }
    });
  }
  updateHint();
  updateAreas();
}
initialize();
