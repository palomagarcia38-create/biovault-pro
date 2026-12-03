/* Photos belong to one reading in one local account. Only resized pixels are stored. */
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
  async function access(key, action, blob) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('photos', action === 'get' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('photos');
      const request = action === 'put' ? store.put(blob, key) : store[action](key);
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
  function paint(view, blob) {
    if (enlarged === view && viewer.open) viewer.close();
    if (view.url) URL.revokeObjectURL(view.url);
    view.url = blob ? URL.createObjectURL(blob) : null;
    const src = view.url || 'assets/photo-posture-' + view.sex + '.webp';
    const label = blob ? 'Foto desta pesagem' : 'Exemplo de postura';
    view.image.src = src;
    view.image.alt = label;
    view.host.dataset.example = String(!blob);
    view.caption.textContent = label;
    view.pick.textContent = blob ? 'Trocar foto' : 'Usar minha foto';
    view.remove.hidden = !blob;
    view.credit.hidden = !!blob;
    view.credit.href = view.sex === 'm' ? 'https://commons.wikimedia.org/wiki/File:Tadasana_-_Yoga_Art_and_Science.jpg' :
      'https://commons.wikimedia.org/wiki/File:Tadasana_Yoga-Asana_Nina-Mel.jpg';
    view.credit.textContent = view.sex === 'm' ? 'W. Fitz-Simon · CC BY-SA 2.5' : 'Kennguru · CC BY 3.0';
  }
  async function load(view) {
    const generation = ++view.generation;
    paint(view, null);
    if (!view.key) return;
    try {
      const blob = await access(view.key, 'get');
      if (generation === view.generation) paint(view, blob);
    } catch {
      if (generation === view.generation) view.status.textContent = 'Não foi possível ler a foto neste aparelho.';
    }
  }
  function bind(host, scope, record, sex) {
    let view = views.get(host);
    if (!view) {
      view = {host, generation: 0, key: undefined, sex: '', url: null};
      for (const name of ['image','caption','pick','remove','input','status','credit']) {
        view[name] = host.querySelector('[data-photo-' + name + ']');
      }
      views.set(host, view);
      host.querySelector('.photo-mat').onclick = () => {
        enlarged = view;
        viewer.querySelector('strong').textContent = view.caption.textContent;
        viewer.querySelector('img').src = view.image.src;
        viewer.querySelector('img').alt = view.image.alt;
        viewer.showModal();
      };
      let picking = null;
      view.pick.onclick = () => {
        if (!view.key) { window.openNewWeighingModal(); return; }
        picking = view.key;
        view.input.value = '';
        view.input.click();
      };
      async function change(key, file) {
        if (!key || key !== view.key) return;
        const generation = view.generation;
        view.pick.disabled = view.remove.disabled = true;
        try {
          const blob = file ? await prepare(file) : null;
          if (view.key !== key || generation !== view.generation) return;
          await access(key, file ? 'put' : 'delete', blob);
          for (const v of views.values()) if (v.key === key) {
            ++v.generation;
            paint(v, blob);
            v.status.textContent = file ? 'Foto salva neste aparelho.' : 'Foto removida.';
          }
        } catch {
          if (view.key === key) view.status.textContent = 'Não foi possível salvar a alteração. Para adicionar uma foto, tente JPG ou PNG.';
        } finally { view.pick.disabled = view.remove.disabled = false; }
      }
      view.input.onchange = () => {
        if (view.input.files[0]) void change(picking, view.input.files[0]);
      };
      view.remove.onclick = () => {
        if (view.key && confirm('Remover a foto desta pesagem neste aparelho?')) void change(view.key, null);
      };
    }
    const key = scope && record?.id ? JSON.stringify([scope, record.id]) : null;
    const ref = sex === 'M' ? 'm' : 'f';
    if (view.key === key && view.sex === ref) return;
    view.key = key;
    view.sex = ref;
    view.status.textContent = '';
    void load(view);
  }
  window.BodyPhotos = {bind};
})();
