/* One reading in one local account. Preserve the original local photograph separately. */
(() => {
  const views = new Map();
  const viewer = document.getElementById('photoViewer');
  let enlarged = null;
  viewer.querySelector('button').onclick = () => viewer.close();
  viewer.addEventListener('close', () => {
    enlarged = null;
    viewer.querySelector('img').removeAttribute('src');
  });
  let databasePromise;
  function database() {
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDB.open('bioshape-reading-photos', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('photos');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }).catch(error => { databasePromise = null; throw error; });
    }
    return databasePromise;
  }
  async function access(key, action, value) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('photos', action === 'get' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('photos');
      const request = action === 'put' ? store.put(value, key) : store[action](key);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = tx.onerror = () => reject(tx.error || request.error);
    });
  }
  async function prepare(file) {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      return await new Promise((resolve, reject) =>
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error()), 'image/jpeg', .93));
    } finally { URL.revokeObjectURL(url); }
  }
  function paint(view, value) {
    if (enlarged === view && viewer.open) viewer.close();
    if (view.avatarUrl) URL.revokeObjectURL(view.avatarUrl);
    if (view.photoUrl) URL.revokeObjectURL(view.photoUrl);
    view.value = value;
    view.avatarUrl = value?.avatar ? URL.createObjectURL(value.avatar) : null;
    view.photoUrl = value?.photo ? URL.createObjectURL(value.photo) : null;
    const label = view.avatarUrl ? 'Avatar desta pesagem' : 'Seu avatar corporal';
    if (view.avatarUrl) view.image.src = view.avatarUrl;
    else view.image.removeAttribute('src');
    view.image.hidden = !view.avatarUrl;
    view.placeholder.hidden = !!view.avatarUrl;
    view.image.alt = label;
    view.host.dataset.avatar = String(!!view.avatarUrl);
    view.caption.textContent = label;
    view.pick.textContent = view.photoUrl ? 'Trocar foto' : 'Criar com minha foto';
    view.create.hidden = !view.photoUrl || !!view.avatarUrl;
    view.original.hidden = !view.photoUrl;
    view.remove.hidden = !view.photoUrl;
    view.mat.disabled = !view.avatarUrl;
  }

  const pending = new Set();
  const same = (view, key, generation) => view.key === key && view.generation === generation;
  function busy(view) {
    const disabled = view.loading || pending.has(view.key);
    for (const name of ['pick','create','remove']) view[name].disabled = disabled;
    view.host.setAttribute('aria-busy', String(disabled));
  }
  async function load(view) {
    const generation = ++view.generation, key = view.key;
    paint(view, null);
    view.loading = !!key;
    busy(view);
    if (!key) return;
    try {
      const value = await access(key, 'get');
      if (same(view, key, generation)) paint(view, value instanceof Blob ? {photo:value} : value);
    } catch {
      if (same(view, key, generation)) view.status.textContent = 'Não foi possível ler o registro neste aparelho.';
    } finally {
      if (same(view, key, generation)) { view.loading = false; busy(view); }
    }
  }
  function show(view, original = false) {
    const src = original ? view.photoUrl : view.avatarUrl;
    if (!src || viewer.open) return;
    enlarged = view;
    const label = original ? 'Foto original · neste aparelho' : view.caption.textContent;
    viewer.querySelector('strong').textContent = label;
    viewer.querySelector('img').src = src;
    viewer.querySelector('img').alt = label;
    viewer.showModal();
  }
  async function change(view, key, operation, file) {
    if (!key || key !== view.key || view.loading || pending.has(key)) return;
    const generation = view.generation;
    const active = () => same(view,key,generation);
    const matching = () => [...views.values()].filter(v => v.key === key);
    pending.add(key);
    for (const v of matching()) {
      busy(v);
      v.status.textContent = operation === 'remove' ? '' : 'Criando avatar neste aparelho…';
    }
    try {
      let value;
      if (operation === 'remove') await access(key, 'delete');
      else {
        const photo = operation === 'pick' ? await prepare(file) : view.value?.photo;
        if (!photo || !active()) return;
        const avatar = await window.BodyAvatar.create(photo);
        if (!active()) return;
        value = {photo, avatar};
        await access(key, 'put', value);
      }
      for (const v of matching()) {
        paint(v, value);
        v.status.textContent = operation === 'remove' ? 'Foto e avatar removidos deste aparelho.' : '';
      }
    } catch (error) {
      for (const v of matching()) v.status.textContent = error.message === 'AVATAR_SUBJECT'
        ? 'Não consegui separar a pessoa do fundo. Tente uma foto de frente, bem iluminada, com uma só pessoa.'
        : operation === 'remove' ? 'Não foi possível remover a foto.' : 'Não foi possível criar o avatar. Tente outra foto em JPG ou PNG.';
    } finally {
      pending.delete(key);
      for (const v of matching()) {
        if (v.status.textContent === 'Criando avatar neste aparelho…') v.status.textContent = '';
        busy(v);
      }
    }
  }
  function bind(host, scope, record) {
    let view = views.get(host);
    if (!view) {
      view = {host, generation: 0, key: undefined, loading: false};
      for (const name of ['image','caption','pick','remove','input','status','create','original','placeholder']) {
        view[name] = host.querySelector('[data-photo-' + name + ']');
      }
      views.set(host, view);
      view.mat=host.querySelector('.photo-mat');
      view.mat.onclick = () => show(view);
      view.original.onclick = () => show(view,true);
      let picking = null;
      view.pick.onclick = () => {
        if (!view.key) { window.openNewWeighingModal(); return; }
        picking = view.key;
        view.input.value = '';
        view.input.click();
      };
      view.input.onchange = () => {
        if (view.input.files[0]) void change(view,picking,'pick',view.input.files[0]);
      };
      view.create.onclick = () => void change(view,view.key,'create');
      view.remove.onclick = () => {
        if (view.key && confirm('Remover a foto e o avatar desta pesagem neste aparelho?')) void change(view, view.key,'remove');
      };
    }
    const key = scope && record?.id ? JSON.stringify([scope, record.id]) : null;
    if (view.key === key) return;
    view.key = key;
    view.status.textContent = '';
    void load(view);
  }
  window.BodyPhotos = {bind};
})();
