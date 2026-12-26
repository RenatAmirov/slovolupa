'use strict';

(() => {
  const origin = location.origin;
  if (origin !== 'https://health-diary-rnx.xunirabul.chatgpt.site' && origin !== 'http://127.0.0.1:43183') return;
  const googleChrome = navigator.userAgentData?.brands.find(({brand}) => brand === 'Google Chrome');
  if (!googleChrome) return;

  window.addEventListener('message', async event => {
    const {data, ports} = event;
    const reply = ports[0];
    if (event.source !== window || event.origin !== origin || data?.protocol !== 'health-diary.slovolupa.v1' || !reply) return;
    try {
      if (Number(googleChrome.version) < 148) {
        reply.postMessage({error:'Для открытия книг из дневника обновите Google Chrome до версии 148 или новее.'});
      } else if (data.action === 'probe') {
        reply.postMessage({ok:true});
      } else if (data.action === 'open' && data.file instanceof File && /\.(pdf|djvu?)$/i.test(data.file.name)) {
        const result = await chrome.runtime.sendMessage({type:'open-diary-book', file:data.file});
        reply.postMessage(result ?? {error:'Обновите Словолупу и перезагрузите дневник.'});
      } else {
        reply.postMessage({error:'Выберите книгу в формате PDF или DjVu.'});
      }
    } catch {
      reply.postMessage({error:'Обновите Словолупу и перезагрузите дневник.'});
    } finally {
      reply.close();
    }
  });
})();
