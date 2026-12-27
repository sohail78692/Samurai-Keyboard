// Google Analytics, for the live site only: local builds, previews and forks are never counted.
const ID = 'G-CD6RH4BB5C', HOST = 'samurai3dkeyboard.pages.dev';
// Where cookies need a yes first (EEA, UK, Switzerland) visits are counted without any.
const ASK_FIRST = 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH'.split(' ');
const NO_ADS = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };

let started = false;
export function countVisit() {
  if (started || location.hostname !== HOST) return;
  started = true;
  const queue = (window.dataLayer ??= []);
  function gtag() { queue.push(arguments); } // the tag only reads real arguments objects
  gtag('consent', 'default', { ...NO_ADS, analytics_storage: 'granted' });
  gtag('consent', 'default', { ...NO_ADS, analytics_storage: 'denied', region: ASK_FIRST });
  gtag('js', new Date());
  gtag('config', ID, { allow_google_signals: false });
  document.head.append(Object.assign(document.createElement('script'), { async: true, src: `https://www.googletagmanager.com/gtag/js?id=${ID}` }));
}
