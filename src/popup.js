import { AUDIENCES, readSettings } from './settings.js';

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
  for (const key of Object.keys(settings)) {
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
        status.textContent = 'Не удалось сохранить настройки';
      }
    });
  }
  updateHint();
}
initialize();
