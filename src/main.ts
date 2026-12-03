import './styles.css';
import { embedDataUrl, fetchManifest, fileToDataUrl, loadLibraryIndex, toDataUrl } from './browser-image.ts';
import { openCamera, stopStream } from './camera.ts';
import { CARD_LABEL, FEATURES, RESULT_LABEL } from './features.ts';
import type { Feature } from './features.ts';
import { formatResult } from './format.ts';
import { getLocation } from './geo.ts';
import { identify } from './match.ts';
import { createIndexedDbStore, newRecordId } from './records.ts';
import type { TreeRecord } from './records.ts';

type Screen = 'capture' | 'camera' | 'results' | 'records' | 'credits';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const store = createIndexedDbStore();
/** Captured photos in capture order; re-capturing a feature keeps its position. */
const photos = new Map<Feature, { dataUrl: string; vector: Float32Array }>();
let resultLines: string[] = [];
let resultSpecies: string | null = null;
let extraPhotos: string[] = [];
/** Set after the first save so later saves of the same tree update that record. */
let savedRecord: { id: string; createdAt: string } | null = null;
let stream: MediaStream | null = null;
let cameraFeature: Feature = 'leaves';
let identifyRun = 0;

function showError(message: string) {
  $('error').textContent = message;
}

function show(screen: Screen) {
  if (screen !== 'camera') {
    stopStream(stream);
    stream = null;
  }
  for (const s of ['capture', 'camera', 'results', 'records', 'credits'] as Screen[]) {
    $(`screen-${s}`).hidden = s !== screen;
  }
  document.querySelectorAll<HTMLButtonElement>('nav button').forEach((b) => {
    if (b.dataset.nav === screen) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  showError('');
  $(`h-${screen}`).focus();
  if (screen === 'records') void renderRecords();
  if (screen === 'credits') void renderCredits();
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function thumb(src: string, caption: string, alt: string) {
  return el('li', {}, el('figure', {}, el('img', { src, alt }), el('figcaption', { textContent: caption })));
}

function renderCards() {
  $('cards').replaceChildren(
    ...FEATURES.map((f) => {
      const p = photos.get(f);
      const button = el('button', { type: 'button', className: 'card' });
      button.dataset.feature = f;
      if (p) button.append(el('img', { src: p.dataUrl, alt: '' }));
      button.append(
        el('span', { textContent: CARD_LABEL[f] }),
        el('span', { className: 'status', textContent: p ? 'Photo taken. Press to retake.' : 'No photo yet' }),
      );
      button.addEventListener('click', () => void openCameraScreen(f));
      return el('li', {}, button);
    }),
  );
  $('to-results').hidden = photos.size === 0;
}

function renderResults() {
  $('thumbs').replaceChildren(
    ...[...photos].map(([f, p]) => thumb(p.dataUrl, CARD_LABEL[f], `Captured photo of ${RESULT_LABEL[f]}`)),
  );
  $('result').replaceChildren(...resultLines.map((line) => el('p', { textContent: line })));
}

async function runIdentification() {
  const run = ++identifyRun;
  resultLines = [];
  resultSpecies = null;
  const save = $<HTMLButtonElement>('save');
  save.disabled = true;
  $('result').replaceChildren(el('p', { textContent: 'Identifying…' }));
  try {
    const index = await loadLibraryIndex();
    const result = identify(index, [...photos].map(([feature, p]) => ({ feature, vector: p.vector })));
    if (run !== identifyRun) return;
    resultLines = result ? formatResult(result) : [];
    resultSpecies = result?.species ?? null;
    renderResults();
  } catch (err) {
    if (run !== identifyRun) return;
    $('result').replaceChildren();
    showError(`Identification failed: ${(err as Error).message}`);
  } finally {
    if (run === identifyRun) save.disabled = false;
  }
}

async function acceptPhoto(feature: Feature, dataUrl: string) {
  const vector = await embedDataUrl(dataUrl);
  photos.set(feature, { dataUrl, vector });
  renderCards();
  show('results');
  renderResults();
  await runIdentification();
}

async function openCameraScreen(feature: Feature) {
  cameraFeature = feature;
  $('h-camera').textContent = CARD_LABEL[feature];
  const video = $<HTMLVideoElement>('viewfinder');
  const capture = $<HTMLButtonElement>('capture-btn');
  const message = $('camera-message');
  const fallback = $('camera-fallback');
  $<HTMLInputElement>('file-input').value = '';
  capture.disabled = true;
  message.hidden = true;
  fallback.hidden = true;
  video.hidden = false;
  capture.hidden = false;
  show('camera');

  const state = await openCamera({ isSecureContext: window.isSecureContext, mediaDevices: navigator.mediaDevices });
  if ($('screen-camera').hidden || cameraFeature !== feature) {
    if (state.ok) stopStream(state.stream);
    return;
  }
  if (!state.ok) {
    video.hidden = true;
    capture.hidden = true;
    message.textContent = state.message;
    message.hidden = false;
    fallback.hidden = false;
    return;
  }
  stream = state.stream;
  video.srcObject = stream;
  try {
    await video.play();
  } catch {
    // Autoplay can be refused; the loadeddata handler below still enables capture.
  }
  if (video.readyState >= 2) capture.disabled = false;
  else video.addEventListener('loadeddata', () => (capture.disabled = false), { once: true });
}

async function onCapture() {
  try {
    const dataUrl = toDataUrl($<HTMLVideoElement>('viewfinder'));
    await acceptPhoto(cameraFeature, dataUrl);
  } catch (err) {
    showError(`Could not capture the photo: ${(err as Error).message}`);
  }
}

async function onFileChosen(input: HTMLInputElement) {
  const file = input.files?.[0];
  if (!file) return;
  try {
    await acceptPhoto(cameraFeature, await fileToDataUrl(file));
  } catch (err) {
    showError(`Could not read the photo: ${(err as Error).message}`);
  }
}

async function onExtraChosen(input: HTMLInputElement) {
  const failed: string[] = [];
  for (const file of Array.from(input.files ?? [])) {
    try {
      extraPhotos.push(await fileToDataUrl(file));
    } catch {
      failed.push(file.name);
    }
  }
  if (failed.length) showError(`Could not read: ${failed.join(', ')}`);
  input.value = '';
  $('extra-preview').replaceChildren(
    ...extraPhotos.map((src, i) => thumb(src, `Picture ${i + 1}`, `Additional picture ${i + 1}`)),
  );
}

async function onSave(event: SubmitEvent) {
  event.preventDefault();
  const status = $('save-status');
  const save = $<HTMLButtonElement>('save');
  if (photos.size === 0 || resultLines.length === 0 || !resultSpecies) {
    status.textContent = 'Take at least one photo before saving.';
    return;
  }
  save.disabled = true;
  status.textContent = 'Saving…';
  try {
    const { location, note } = await getLocation(navigator.geolocation);
    const isUpdate = savedRecord !== null;
    savedRecord ??= { id: newRecordId(), createdAt: new Date().toISOString() };
    const record: TreeRecord = {
      ...savedRecord,
      species: resultSpecies,
      resultLines,
      photos: [...photos].map(([feature, p]) => ({ feature, dataUrl: p.dataUrl })),
      extraPhotos,
      notes: $<HTMLTextAreaElement>('notes').value.trim(),
      location,
      locationNote: note,
    };
    if (isUpdate) await store.update(record);
    else await store.add(record);
    status.replaceChildren(el('p', { textContent: isUpdate ? 'Record updated.' : 'Record saved.' }));
    if (note) status.append(el('p', { className: 'note', textContent: note }));
    $('new-tree').hidden = false;
  } catch (err) {
    status.textContent = '';
    showError(`The record could not be saved: ${(err as Error).message}`);
  } finally {
    // Stay disabled if a re-identification started while saving.
    save.disabled = resultLines.length === 0;
  }
}

function notesEditor(r: TreeRecord) {
  const id = `notes-${r.id}`;
  const area = document.createElement('textarea');
  area.id = id;
  area.rows = 2;
  area.value = r.notes;
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Save notes';
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const latest = (await store.get(r.id)) ?? r;
      await store.update({ ...latest, notes: area.value.trim() });
      status.textContent = ' Notes saved.';
    } catch (err) {
      showError(`Notes could not be saved: ${(err as Error).message}`);
    } finally {
      button.disabled = false;
    }
  });
  const label = document.createElement('label');
  label.htmlFor = id;
  label.textContent = 'Notes';
  const p = document.createElement('p');
  p.append(label, area, button, status);
  return p;
}

function resetTree() {
  photos.clear();
  resultLines = [];
  resultSpecies = null;
  extraPhotos = [];
  savedRecord = null;
  identifyRun++;
  $<HTMLButtonElement>('save').disabled = false;
  $<HTMLTextAreaElement>('notes').value = '';
  $('extra-preview').replaceChildren();
  $('save-status').replaceChildren();
  $('new-tree').hidden = true;
  renderCards();
  renderResults();
  show('capture');
}

function formatLocation(r: TreeRecord): string {
  if (!r.location) return r.locationNote ?? 'No location';
  const { latitude, longitude, accuracy } = r.location;
  return `Location: ${latitude.toFixed(5)}, ${longitude.toFixed(5)} (within ${Math.round(accuracy)} m)`;
}

async function renderRecords() {
  const list = $('records-list');
  try {
    const records = await store.list();
    if (records.length === 0) {
      list.replaceChildren(el('li', { textContent: 'No records yet.' }));
      return;
    }
    list.replaceChildren(
      ...records.map((r) =>
        el(
          'li',
          {},
          el(
            'article',
            {},
            el('h3', { textContent: r.species }),
            el('p', { textContent: new Date(r.createdAt).toLocaleString() }),
            ...r.resultLines.slice(1).map((line) => el('p', { textContent: line })),
            el('p', { textContent: formatLocation(r) }),
            notesEditor(r),
            el(
              'ul',
              { className: 'thumbs' },
              ...r.photos.map((p) => thumb(p.dataUrl, CARD_LABEL[p.feature], `Photo of ${RESULT_LABEL[p.feature]}`)),
              ...r.extraPhotos.map((src, i) => thumb(src, `Picture ${i + 1}`, `Additional picture ${i + 1}`)),
            ),
          ),
        ),
      ),
    );
  } catch (err) {
    showError(`Records could not be loaded: ${(err as Error).message}`);
  }
}

async function renderCredits() {
  try {
    const manifest = await fetchManifest();
    $('credits-note').textContent = manifest.note ?? '';
    $('credits-list').replaceChildren(
      ...manifest.entries.map((e) =>
        el('li', { textContent: `${e.species}, ${e.feature} (${e.file}): ${e.author}, ${e.license}, ${e.sourceUrl}` }),
      ),
    );
  } catch (err) {
    showError((err as Error).message);
  }
}

document.querySelectorAll<HTMLButtonElement>('nav button').forEach((b) =>
  b.addEventListener('click', () => show(b.dataset.nav as Screen)),
);
$('capture-btn').addEventListener('click', () => void onCapture());
$('camera-cancel').addEventListener('click', () => show(photos.size ? 'results' : 'capture'));
$<HTMLInputElement>('file-input').addEventListener('change', (e) => void onFileChosen(e.target as HTMLInputElement));
$<HTMLInputElement>('extra').addEventListener('change', (e) => void onExtraChosen(e.target as HTMLInputElement));
$('add-photo').addEventListener('click', () => show('capture'));
$('to-results').addEventListener('click', () => show('results'));
$('new-tree').addEventListener('click', resetTree);
$<HTMLFormElement>('save-form').addEventListener('submit', (e) => void onSave(e));
window.addEventListener('pagehide', () => stopStream(stream));

renderCards();
document.querySelector('nav button[data-nav="capture"]')?.setAttribute('aria-current', 'page');

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    // Without a service worker the app still works online.
  });
}
// Warm the library index so the first identification is fast.
void loadLibraryIndex().catch(() => {});
