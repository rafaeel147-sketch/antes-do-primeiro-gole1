// Proximidade determinística para UPAs do diretório de Serviços em Goiânia.
// Usa coordenadas oficiais incluídas no app, inclusive offline. O GPS fica em memória.
(function serviceProximityAddon(){
  const GEO_SOURCE = window.RAPSGoianiaUpaGeo?.source;
  const publicCoordinates = window.RAPSGoianiaUpaGeo?.coordinates || {};
  const expectedCount = 5;

  let deviceLocation = null;
  let proximityActive = false;
  let positionRequest = 0;
  let locationError = "";
  let observerTimer = null;

  function isPlausibleGoianiaCoordinate(lat,lng){
    return Number.isFinite(lat) && Number.isFinite(lng)
      && lat >= -16.87 && lat <= -16.51
      && lng >= -49.61 && lng <= -49.10;
  }

  function haversineKm(a,b){
    const rad = degrees => degrees * Math.PI / 180;
    const earthKm = 6371.0088;
    const dLat = rad(b.lat - a.lat);
    const dLng = rad(b.lng - a.lng);
    const lat1 = rad(a.lat);
    const lat2 = rad(b.lat);
    const h = Math.sin(dLat/2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng/2) ** 2;
    return 2 * earthKm * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function cardCnes(card){
    return card?.dataset.serviceCnes || null;
  }

  function coordinateFor(cnes){
    const points = window.__rapsServiceProximityTestCoordinates || publicCoordinates;
    const item = points[cnes];
    if(!item || !isPlausibleGoianiaCoordinate(item.lat,item.lng)) return null;
    return item;
  }

  function routeLink(card){
    return [...(card?.querySelectorAll('a') || [])].find(a => /Traçar rota/i.test(a.textContent || '')) || null;
  }

  function currentCards(){
    return [...document.querySelectorAll('#serviceResults .service-card')];
  }

  function currentUpaCards(){
    return currentCards().filter(card => card.dataset.serviceKindCard === "upa");
  }

  function exactRouteUrl(geo){
    const url = new URL('https://www.google.com/maps/dir/');
    url.searchParams.set('api','1');
    if(deviceLocation) url.searchParams.set('origin',`${deviceLocation.lat},${deviceLocation.lng}`);
    url.searchParams.set('destination',`${geo.lat},${geo.lng}`);
    return url.toString();
  }

  function addDistanceBadge(card,distance){
    let badge = card.querySelector('[data-service-proximity-distance]');
    if(!badge){
      badge = document.createElement('span');
      badge.className = 'badge';
      badge.dataset.serviceProximityDistance = '1';
      badge.style.marginTop = '8px';
      const heading = card.querySelector('.service-card-top > div') || card.querySelector('h3')?.parentElement;
      heading?.appendChild(badge);
    }
    const text = `≈ ${distance < 10 ? distance.toFixed(1) : Math.round(distance)} km em linha reta`;
    if(badge && badge.textContent !== text) badge.textContent = text;
  }

  function decorateAndMaybeSort(){
    if(!proximityActive || !deviceLocation) return {withCoordinates:0,totalUpas:0,allVisibleAreUpas:false};
    const container = document.getElementById('serviceResults');
    if(!container) return {withCoordinates:0,totalUpas:0,allVisibleAreUpas:false};

    const cards = currentCards();
    const upaCards = currentUpaCards();
    const ranked = upaCards.map((card,index) => {
      const cnes = cardCnes(card);
      const geo = coordinateFor(cnes);
      const distance = geo ? haversineKm(deviceLocation,geo) : null;
      if(geo && Number.isFinite(distance)){
        addDistanceBadge(card,distance);
        const link = routeLink(card);
        if(link){
          link.href = exactRouteUrl(geo);
          link.dataset.serviceProximityExact = '1';
          link.title = 'Destino por coordenada publicada pela Prefeitura de Goiânia';
        }
      }
      return {card,index,distance};
    });

    const allVisibleAreUpas = cards.length > 0 && cards.length === upaCards.length;
    const withCoordinates = ranked.filter(item => Number.isFinite(item.distance)).length;
    const complete = allVisibleAreUpas && ranked.length === expectedCount && withCoordinates === expectedCount
      && new Set(upaCards.map(cardCnes)).size === expectedCount;
    let ambiguous = false;
    if(complete){
      const sorted = ranked.slice().sort((a,b) => a.distance-b.distance || a.index-b.index);
      // A incerteza da posição pode inverter a ordem entre as duas primeiras.
      ambiguous = sorted.length > 1 && sorted[1].distance-sorted[0].distance <= 2*deviceLocation.accuracy/1000;
      if(!ambiguous && sorted.some((item,index) => item.card !== cards[index])){
        sorted.forEach(item => container.appendChild(item.card));
      }
    }
    return {withCoordinates,totalUpas:ranked.length,allVisibleAreUpas,complete,ambiguous};
  }

  function ensureTransparencyNote(){
    const status = document.getElementById('locationStatus');
    if(!status || document.getElementById('serviceProximityTransparency')) return;
    const note = document.createElement('p');
    note.id = 'serviceProximityTransparency';
    note.className = 'small';
    note.innerHTML = `O app usa <a href="${GEO_SOURCE}" target="_blank" rel="noopener noreferrer">coordenadas públicas da Prefeitura (SEI 6740238, p. 20) ↗</a>, incluídas na versão offline. Seu GPS não é enviado para calcular a distância em linha reta.`;
    status.insertAdjacentElement('afterend',note);
  }

  function setStatus(text,state){
    const status = document.getElementById('locationStatus');
    if(!status) return;
    if(status.dataset.state !== state) status.dataset.state = state;
    if(status.textContent !== text) status.textContent = text;
  }

  function updateStatus(result){
    const privacy = ' Sua localização fica apenas em memória no navegador.';
    if(result.complete && !result.ambiguous){
      setStatus('5 de 5 UPAs ordenadas pela distância estimada em linha reta. Percurso pelas ruas pode ser diferente.'+privacy,'ok');
    } else if(result.complete){
      setStatus('A precisão do GPS não permite distinguir as duas UPAs mais próximas com segurança. Nenhuma primeira colocada confirmada. Consulte as rotas.'+privacy,'error');
    } else if(result.allVisibleAreUpas){
      setStatus('Comparação PARCIAL: '+result.withCoordinates+' de '+expectedCount+' UPAs com coordenadas nesta tela. Nenhuma UPA pode ser confirmada como a mais próxima de todas. Retire filtros adicionais.'+privacy,'error');
    } else {
      setStatus('Selecione UPA 24h e retire filtros adicionais para comparar as cinco UPAs em linha reta.'+privacy,'ok');
    }
  }

  function refresh(){
    if(!proximityActive || !deviceLocation) return;
    updateStatus(decorateAndMaybeSort());
  }

  function requestDeviceLocation(){
    const request = ++positionRequest;
    proximityActive = false;
    deviceLocation = null;
    locationError = '';
    const select = document.getElementById('serviceType');
    if(select) select.dispatchEvent(new Event('change',{bubbles:true}));
    if(!navigator.geolocation){
      locationError = 'Este navegador não oferece geolocalização. Nenhuma UPA foi classificada por distância; use as rotas por endereço.';
      setStatus(locationError,'error');
      return;
    }
    const button = document.getElementById('useLocation');
    if(button) button.textContent = 'Obtendo localização…';
    setStatus('Obtendo sua localização para calcular a proximidade das UPAs…','');
    navigator.geolocation.getCurrentPosition(position => {
      if(request !== positionRequest || !document.getElementById('serviceResults')) return;
      const {latitude:lat,longitude:lng,accuracy} = position.coords;
      if(!isPlausibleGoianiaCoordinate(lat,lng)||!Number.isFinite(accuracy)||accuracy<0||accuracy>1000){
        locationError = 'GPS fora da área de Goiânia ou impreciso. Nenhuma UPA foi classificada por distância; use as rotas por endereço.';
        setStatus(locationError,'error');
        if(button) button.textContent = 'Tentar localização novamente';
        return;
      }
      deviceLocation = {lat,lng,accuracy};
      proximityActive = true;
      if(button) button.textContent = '✓ Proximidade ativada (Localização ativada)';
      ensureTransparencyNote();
      refresh();
    }, error => {
      if(request !== positionRequest) return;
      const messages = {
        1:'Permissão de localização negada.',
        2:'Não foi possível determinar sua localização agora.',
        3:'A localização demorou demais para responder.'
      };
      locationError = (messages[error.code] || 'Não foi possível obter sua localização.')+' Nenhuma UPA foi classificada por distância; use as rotas por endereço.';
      setStatus(locationError,'error');
      if(button) button.textContent = 'Tentar localização novamente';
    }, {enableHighAccuracy:true,timeout:15000,maximumAge:0});
  }

  function scheduleRefresh(){
    clearTimeout(observerTimer);
    observerTimer = setTimeout(() => {
      ensureTransparencyNote();
      if(proximityActive) refresh();
      else if(locationError) setStatus(locationError,"error");
    },80);
  }

  // Substitui o listener legado da página de Serviços quando o usuário escolhe usar GPS.
  document.addEventListener('click',event => {
    const button = event.target.closest('#useLocation');
    if(!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    requestDeviceLocation();
  },true);

  const observer = new MutationObserver(scheduleRefresh);
  observer.observe(document.getElementById('conteudo') || document.body,{childList:true,subtree:true});
  scheduleRefresh();

  window.__rapsServiceProximity = {
    source:GEO_SOURCE,
    haversineKm,
    refresh,
    get active(){ return proximityActive; },
    get deviceLocation(){ return deviceLocation ? {...deviceLocation} : null; }
  };
})();
