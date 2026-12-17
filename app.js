'use strict';

/* --------------------------------------------------------------------------
   Badminton — suivi de matchs
   Application 100 % statique : localStorage + DOM natif, aucune dépendance.
   -------------------------------------------------------------------------- */

const STORAGE_KEY = 'bt_matches';
const MAX_NAME_LENGTH = 60;

const WEEKDAYS_DOT = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const WEEKDAYS_PLAIN = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'];
const MONTHS_DOT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MONTHS_PLAIN = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];

const $ = (id) => document.getElementById(id);

const els = {
  body: document.body,

  storageAlert: $('storage-alert'),
  storageAlertTitle: $('storage-alert-title'),
  storageAlertText: $('storage-alert-text'),
  storageAlertActions: $('storage-alert-actions'),
  rawExportBtn: $('raw-export-btn'),
  resetStorageBtn: $('reset-storage-btn'),

  viewForm: $('view-form'),
  viewHistory: $('view-history'),
  formTitle: $('form-title'),
  formEyebrow: $('form-eyebrow'),
  cancelEditBtn: $('cancel-edit-btn'),
  form: $('match-form'),
  formError: $('form-error'),

  dateInput: $('match-date'),
  dateError: $('date-error'),
  winBtn: $('result-win'),
  lossBtn: $('result-loss'),
  resultError: $('result-error'),

  partnerField: $('partner-field'),
  partnerChips: $('partner-chips'),
  partnerInput: $('partner-input'),
  partnerList: $('partner-suggestions'),
  partnerError: $('partner-error'),

  opponentsField: $('opponents-field'),
  opponentsChips: $('opponents-chips'),
  opponentsInput: $('opponents-input'),
  opponentsList: $('opponents-suggestions'),
  opponentsError: $('opponents-error'),

  comment: $('match-comment'),

  historyTitle: $('history-title'),
  historyContent: $('history-content'),
  historyGroups: $('history-groups'),
  historyEmpty: $('history-empty'),
  emptyNewBtn: $('empty-new-btn'),
  summaryRecord: $('summary-record'),
  summaryPercent: $('summary-percent'),
  summaryBarFill: $('summary-bar-fill'),
  exportBtn: $('export-btn'),
  importBtn: $('import-btn'),
  copyBtn: $('copy-btn'),
  importFile: $('import-file'),
  dataStatus: $('data-status'),

  saveBar: $('save-bar'),
  saveBtn: $('save-btn'),
  deleteMatchBtn: $('delete-match-btn'),

  navNew: $('nav-new'),
  navHistory: $('nav-history'),

  toast: $('toast'),

  confirmDialog: $('confirm-dialog'),
  confirmDialogTitle: $('confirm-dialog-title'),
  confirmDialogText: $('confirm-dialog-text'),
  confirmDialogBtn: $('confirm-dialog-btn'),

  importDialog: $('import-dialog'),
  importDialogText: $('import-dialog-text'),
};

const state = {
  matches: [],
  view: 'form',
  mode: 'create', // 'create' | 'edit'
  editingId: null,
  editingCreatedAt: null,
  corruptRaw: null,
  storageUnavailable: false,
  confirmAction: null,
  pendingImport: null,
};

const draft = {
  result: null, // 'win' | 'loss' | null
  partner: [], // 0 ou 1 nom
  opponents: [], // 1 ou 2 noms
};

const CHIP_FIELDS = {
  partner: {
    max: 1,
    maxMessage: 'Un seul partenaire maximum.',
    input: els.partnerInput,
    field: els.partnerField,
    chips: els.partnerChips,
    list: els.partnerList,
    error: els.partnerError,
    placeholder: () => 'Ajouter un partenaire…',
  },
  opponents: {
    max: 2,
    maxMessage: 'Deux adversaires maximum.',
    input: els.opponentsInput,
    field: els.opponentsField,
    chips: els.opponentsChips,
    list: els.opponentsList,
    error: els.opponentsError,
    placeholder: (count) => (count === 0 ? 'Ajouter un adversaire…' : 'Ajouter un 2e adversaire…'),
  },
};

const combo = {
  partner: { suggestions: [], activeIndex: -1, composing: false },
  opponents: { suggestions: [], activeIndex: -1, composing: false },
};

/* --------------------------------------------------------------------------
   Dates (toujours en heure locale, jamais en UTC pour l'affichage)
   -------------------------------------------------------------------------- */

function pad2(value) {
  return String(value).padStart(2, '0');
}

function todayLocalISO() {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function parseIsoDate(iso) {
  if (typeof iso !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(2000, 0, 1, 12, 0, 0, 0);
  date.setFullYear(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return { year, month, day, weekday: date.getDay() };
}

function isValidIsoDate(iso) {
  return parseIsoDate(iso) !== null;
}

// En-tête de l'historique : « mar. 15 déc. »
function formatDayHeading(iso) {
  const parts = parseIsoDate(iso);
  if (!parts) return iso;
  return `${WEEKDAYS_DOT[parts.weekday]} ${parts.day} ${MONTHS_DOT[parts.month - 1]}`;
}

// En-tête du texte copié : « mar 15 déc »
function formatDayHeader(iso) {
  const parts = parseIsoDate(iso);
  if (!parts) return iso;
  return `${WEEKDAYS_PLAIN[parts.weekday]} ${parts.day} ${MONTHS_PLAIN[parts.month - 1]}`;
}

/* --------------------------------------------------------------------------
   Noms de joueurs
   -------------------------------------------------------------------------- */

function normalizeName(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanName(value) {
  return String(value)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH);
}

function matchTimestamp(match) {
  const created = Date.parse(match.createdAt);
  if (Number.isFinite(created)) return created;
  const parts = parseIsoDate(match.date);
  if (parts) return new Date(parts.year, parts.month - 1, parts.day, 12).getTime();
  return 0;
}

function comparePlayers(a, b) {
  return (
    b.count - a.count ||
    b.lastUsed - a.lastUsed ||
    a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' })
  );
}

// Liste des joueurs connus, dérivée des matchs (aucune table de joueurs).
// La première graphie rencontrée est conservée ; tri : fréquence puis récence.
function derivePlayers(matches) {
  const players = new Map();
  for (const match of matches) {
    const timestamp = matchTimestamp(match);
    const seenInMatch = new Set();
    for (const rawName of [...match.partners, ...match.opponents]) {
      const key = normalizeName(rawName);
      if (!key) continue;
      let player = players.get(key);
      if (!player) {
        player = { key, name: rawName, count: 0, lastUsed: 0 };
        players.set(key, player);
      }
      if (!seenInMatch.has(key)) {
        player.count += 1;
        seenInMatch.add(key);
      }
      if (timestamp > player.lastUsed) player.lastUsed = timestamp;
    }
  }
  return [...players.values()];
}

function wordStartsWith(text, query) {
  if (!query) return false;
  if (text.startsWith(query)) return true;
  return text.split(/[\s\-'’./]+/).some((word) => word.startsWith(query));
}

function computeSuggestions(kind, query) {
  const used = new Set([...draft.partner, ...draft.opponents].map(normalizeName));
  const normalizedQuery = normalizeName(query);
  const available = derivePlayers(state.matches).filter((player) => !used.has(player.key));

  if (!normalizedQuery) return available.sort(comparePlayers);

  return available
    .map((player) => ({ ...player, startsWord: wordStartsWith(player.key, normalizedQuery) }))
    .filter((player) => player.key.includes(normalizedQuery))
    .sort((a, b) => Number(b.startsWord) - Number(a.startsWord) || comparePlayers(a, b));
}

/* --------------------------------------------------------------------------
   Stockage local + validation du format
   -------------------------------------------------------------------------- */

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validateMatches(payload) {
  if (!Array.isArray(payload)) {
    return { ok: false, error: 'le fichier doit contenir un tableau JSON de matchs.' };
  }

  const ids = new Set();
  const matches = [];

  for (let index = 0; index < payload.length; index += 1) {
    const item = payload[index];
    const label = `Match ${index + 1}`;

    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: `${label} : objet attendu.` };
    }

    const { id, date, result, partners, opponents, comment, createdAt } = item;

    if (typeof id !== 'string' || id.trim() === '') {
      return { ok: false, error: `${label} : identifiant manquant ou invalide.` };
    }
    if (ids.has(id)) {
      return { ok: false, error: `${label} : identifiant en double.` };
    }
    ids.add(id);

    if (!isValidIsoDate(date)) {
      return { ok: false, error: `${label} : date invalide (format attendu AAAA-MM-JJ).` };
    }
    if (result !== 'win' && result !== 'loss') {
      return { ok: false, error: `${label} : résultat invalide (« win » ou « loss » attendu).` };
    }
    if (
      !Array.isArray(partners) ||
      partners.length > 1 ||
      !partners.every(isNonEmptyString)
    ) {
      return { ok: false, error: `${label} : partenaires invalides (0 ou 1 nom).` };
    }
    if (
      !Array.isArray(opponents) ||
      opponents.length < 1 ||
      opponents.length > 2 ||
      !opponents.every(isNonEmptyString)
    ) {
      return { ok: false, error: `${label} : adversaires invalides (1 ou 2 noms).` };
    }
    if (typeof comment !== 'string') {
      return { ok: false, error: `${label} : commentaire invalide.` };
    }
    if (typeof createdAt !== 'string' || Number.isNaN(Date.parse(createdAt))) {
      return { ok: false, error: `${label} : date de création (createdAt) invalide.` };
    }

    const nameKeys = [...partners, ...opponents].map(normalizeName);
    if (nameKeys.some((key) => key === '')) {
      return { ok: false, error: `${label} : nom de joueur vide.` };
    }
    if (new Set(nameKeys).size !== nameKeys.length) {
      return { ok: false, error: `${label} : un même joueur apparaît plusieurs fois.` };
    }

    matches.push({
      id,
      date,
      result,
      partners: partners.slice(),
      opponents: opponents.slice(),
      comment,
      createdAt,
    });
  }

  return { ok: true, matches };
}

function readStoredMatches() {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    state.storageUnavailable = true;
    state.corruptRaw = null;
    state.matches = [];
    return;
  }

  if (raw === null) {
    state.matches = [];
    state.corruptRaw = null;
    return;
  }

  try {
    const parsed = JSON.parse(raw);
    const validated = validateMatches(parsed);
    if (!validated.ok) {
      state.corruptRaw = raw;
      state.matches = [];
      return;
    }
    state.corruptRaw = null;
    state.matches = validated.matches;
  } catch (error) {
    // JSON corrompu : on garde le contenu brut intact et on n'écrase rien.
    state.corruptRaw = raw;
    state.matches = [];
  }
}

// Écriture atomique : l'état mémoire n'est modifié qu'après une écriture réussie.
function commitMatches(nextMatches) {
  if (state.storageUnavailable || state.corruptRaw !== null) return false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextMatches));
  } catch (error) {
    return false;
  }
  state.matches = nextMatches;
  return true;
}

function refreshStorageAlert() {
  const blocked = state.storageUnavailable || state.corruptRaw !== null;
  els.historyContent.hidden = blocked;

  if (state.storageUnavailable) {
    els.storageAlert.hidden = false;
    els.storageAlertTitle.textContent = 'Stockage local indisponible';
    els.storageAlertText.textContent =
      "Ce navigateur bloque l'accès au stockage local. Les matchs ne peuvent pas être enregistrés ni relus sur cet appareil.";
    els.storageAlertActions.hidden = true;
    return;
  }

  if (state.corruptRaw !== null) {
    els.storageAlert.hidden = false;
    els.storageAlertTitle.textContent = 'Données locales illisibles';
    els.storageAlertText.textContent =
      "Le contenu enregistré sur cet appareil n'est pas un historique valide. Il n'a pas été modifié : exportez-le avant de réinitialiser, sinon il serait perdu.";
    els.storageAlertActions.hidden = false;
    return;
  }

  els.storageAlert.hidden = true;
  els.storageAlertActions.hidden = false;
}

function requestPersistentStorage() {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      const request = navigator.storage.persist();
      if (request && typeof request.catch === 'function') request.catch(() => {});
    }
  } catch (error) {
    // La persistance est un bonus : l'application fonctionne sans.
  }
}

/* --------------------------------------------------------------------------
   Messages d'erreur inline
   -------------------------------------------------------------------------- */

function setError(element, message) {
  element.textContent = message;
  element.hidden = false;
}

function clearError(element) {
  element.textContent = '';
  element.hidden = true;
}

function setFieldError(kind, message) {
  const config = CHIP_FIELDS[kind];
  setError(config.error, message);
  config.field.classList.add('is-invalid');
  config.input.setAttribute('aria-invalid', 'true');
}

function clearFieldError(kind) {
  const config = CHIP_FIELDS[kind];
  clearError(config.error);
  config.field.classList.remove('is-invalid');
  config.input.removeAttribute('aria-invalid');
}

function setDateError(message) {
  setError(els.dateError, message);
  els.dateInput.classList.add('is-invalid');
  els.dateInput.setAttribute('aria-invalid', 'true');
}

function clearDateError() {
  clearError(els.dateError);
  els.dateInput.classList.remove('is-invalid');
  els.dateInput.removeAttribute('aria-invalid');
}

function setResultError(message) {
  setError(els.resultError, message);
}

function clearResultError() {
  clearError(els.resultError);
}

function setFormError(message) {
  setError(els.formError, message);
}

function clearFormError() {
  clearError(els.formError);
}

function clearAllErrors() {
  clearDateError();
  clearResultError();
  clearFieldError('partner');
  clearFieldError('opponents');
  clearFormError();
}

/* --------------------------------------------------------------------------
   Toast
   -------------------------------------------------------------------------- */

let toastTimer = null;

function showToast(message, type = 'success') {
  clearTimeout(toastTimer);
  els.toast.classList.remove('is-visible');
  els.toast.classList.toggle('toast--error', type === 'error');
  els.toast.textContent = message;
  // Force un recalcul pour rejouer l'animation même si le message est identique.
  void els.toast.offsetWidth;
  els.toast.classList.add('is-visible');
  toastTimer = setTimeout(() => {
    els.toast.classList.remove('is-visible');
  }, 3000);
}

function pluralize(count, singular, plural = `${singular}s`) {
  return count > 1 ? plural : singular;
}

/* --------------------------------------------------------------------------
   Champs à chips : rendu, ajout, suppression
   -------------------------------------------------------------------------- */

function updateResultButtons() {
  for (const button of [els.winBtn, els.lossBtn]) {
    const selected = draft.result === button.dataset.result;
    button.classList.toggle('is-selected', selected);
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
  }
}

function renderChipField(kind) {
  const config = CHIP_FIELDS[kind];
  const fragment = document.createDocumentFragment();

  draft[kind].forEach((name, index) => {
    const chip = document.createElement('span');
    chip.className = 'chip';

    const label = document.createElement('span');
    label.className = 'chip-name';
    label.textContent = name;
    label.title = name;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'chip-remove';
    remove.setAttribute('aria-label', `Retirer ${name}`);
    remove.textContent = '×';
    remove.addEventListener('click', (event) => {
      event.stopPropagation();
      removeChip(kind, index);
    });

    chip.append(label, remove);
    fragment.appendChild(chip);
  });

  config.chips.replaceChildren(fragment);

  const isFull = draft[kind].length >= config.max;
  config.field.classList.toggle('is-full', isFull);

  if (isFull) {
    config.input.hidden = true;
    config.input.value = '';
    hideSuggestions(kind);
  } else {
    config.input.hidden = false;
    config.input.placeholder = config.placeholder(draft[kind].length);
  }
}

function addChip(kind, rawName) {
  const config = CHIP_FIELDS[kind];
  const cleaned = cleanName(rawName);
  if (!cleaned) return { ok: false, message: null };

  if (draft[kind].length >= config.max) {
    setFieldError(kind, config.maxMessage);
    return { ok: false, message: config.maxMessage };
  }

  const key = normalizeName(cleaned);
  if (!key) return { ok: false, message: null };

  // Réutilise la graphie existante d'un joueur connu (« axel » → « Axel »).
  const known = derivePlayers(state.matches).find((player) => player.key === key);
  const name = known ? known.name : cleaned;

  const alreadyUsed = [...draft.partner, ...draft.opponents].some(
    (existing) => normalizeName(existing) === key
  );

  if (alreadyUsed) {
    const message = `${name} est déjà dans ce match.`;
    setFieldError(kind, message);
    return { ok: false, message };
  }

  draft[kind].push(name);
  clearFieldError(kind);
  clearFormError();
  renderChipField(kind);
  return { ok: true, name };
}

function removeChip(kind, index) {
  const config = CHIP_FIELDS[kind];
  if (index < 0 || index >= draft[kind].length) return;

  draft[kind].splice(index, 1);
  clearFieldError(kind);
  clearFormError();
  renderChipField(kind);

  config.input.focus({ preventScroll: true });
  renderSuggestions(kind);
}

/* --------------------------------------------------------------------------
   Autocomplétion custom accessible
   -------------------------------------------------------------------------- */

function hideSuggestions(kind) {
  const config = CHIP_FIELDS[kind];
  combo[kind].suggestions = [];
  combo[kind].activeIndex = -1;
  config.list.replaceChildren();
  config.list.hidden = true;
  config.input.setAttribute('aria-expanded', 'false');
  config.input.removeAttribute('aria-activedescendant');
}

function updateActiveSuggestion(kind) {
  const config = CHIP_FIELDS[kind];
  const comboState = combo[kind];
  const options = config.list.children;

  for (let index = 0; index < options.length; index += 1) {
    const option = options[index];
    const active = index === comboState.activeIndex;
    option.classList.toggle('is-active', active);
    option.setAttribute('aria-selected', active ? 'true' : 'false');
    if (active) {
      config.input.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView({ block: 'nearest' });
    }
  }

  if (comboState.activeIndex < 0 || options.length === 0) {
    config.input.removeAttribute('aria-activedescendant');
  }
}

function keepComboInView(kind) {
  requestAnimationFrame(() => {
    const config = CHIP_FIELDS[kind];
    const comboState = combo[kind];
    if (state.view !== 'form' || config.list.hidden) return;
    if (document.activeElement !== config.input) return;

    const option = config.list.children[comboState.activeIndex];
    const target = option || config.field;
    target.scrollIntoView({ block: 'nearest' });
  });
}

function renderSuggestions(kind) {
  const config = CHIP_FIELDS[kind];
  const comboState = combo[kind];
  const input = config.input;

  if (draft[kind].length >= config.max) {
    hideSuggestions(kind);
    return;
  }

  const items = computeSuggestions(kind, input.value);
  comboState.suggestions = items;
  comboState.activeIndex = items.length && input.value.trim() !== '' ? 0 : -1;

  if (items.length === 0) {
    config.list.replaceChildren();
    config.list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    return;
  }

  const fragment = document.createDocumentFragment();
  items.forEach((player, index) => {
    const option = document.createElement('li');
    option.className = 'suggestion';
    option.id = `${kind}-opt-${index}`;
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', 'false');
    option.dataset.index = String(index);

    const name = document.createElement('span');
    name.className = 'suggestion-name';
    name.textContent = player.name;

    const plus = document.createElement('span');
    plus.className = 'suggestion-plus';
    plus.setAttribute('aria-hidden', 'true');
    plus.textContent = '+';

    option.append(name, plus);
    fragment.appendChild(option);
  });

  config.list.replaceChildren(fragment);
  config.list.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  updateActiveSuggestion(kind);
  keepComboInView(kind);
}

function selectSuggestion(kind, index) {
  const config = CHIP_FIELDS[kind];
  const player = combo[kind].suggestions[index];
  if (!player) return;

  const result = addChip(kind, player.name);
  if (!result.ok) {
    hideSuggestions(kind);
    return;
  }

  config.input.value = '';
  hideSuggestions(kind);

  if (!config.input.hidden) {
    config.input.focus({ preventScroll: true });
    renderSuggestions(kind);
  }
}

/* --------------------------------------------------------------------------
   Saisie au clavier, séparateurs, blur et validation en chip
   -------------------------------------------------------------------------- */

function handleChipInput(kind) {
  const config = CHIP_FIELDS[kind];
  const input = config.input;

  clearFieldError(kind);
  clearFormError();

  const value = input.value;
  if (value === '') {
    renderSuggestions(kind);
    return;
  }

  // Virgule et « & » valident immédiatement le nom qui précède.
  if (/[,&]/.test(value)) {
    const parts = value.split(/[,&]/);
    let remainder = parts.pop() ?? '';
    let failedPart = null;

    for (const part of parts) {
      if (config.input.hidden) break;
      const cleaned = cleanName(part);
      if (!cleaned) continue;
      const result = addChip(kind, cleaned);
      if (!result.ok) {
        failedPart = cleaned;
        break;
      }
    }

    if (config.input.hidden) {
      if (!failedPart && remainder.trim() !== '') setFieldError(kind, config.maxMessage);
      input.value = '';
    } else if (failedPart) {
      input.value = failedPart;
    } else {
      input.value = remainder.replace(/^\s+/, '');
    }

    renderSuggestions(kind);
    return;
  }

  renderSuggestions(kind);
}

// Valide tout le contenu du champ (Entrée, perte de focus, enregistrement).
function commitChipInput(kind) {
  const config = CHIP_FIELDS[kind];
  const input = config.input;

  if (input.hidden) {
    input.value = '';
    hideSuggestions(kind);
    return true;
  }

  let value = input.value;

  while (true) {
    const separatorIndex = value.search(/[,&]/);
    if (separatorIndex === -1) break;

    const part = value.slice(0, separatorIndex);
    value = value.slice(separatorIndex + 1).replace(/^\s+/, '');
    const cleaned = cleanName(part);
    if (!cleaned) continue;

    const result = addChip(kind, cleaned);
    if (!result.ok) {
      if (config.input.hidden) {
        input.value = '';
        hideSuggestions(kind);
        return false;
      }
      input.value = cleaned;
      hideSuggestions(kind);
      return false;
    }

    if (config.input.hidden) {
      const hasLeftover = value.trim() !== '';
      if (hasLeftover) setFieldError(kind, config.maxMessage);
      input.value = '';
      hideSuggestions(kind);
      return !hasLeftover;
    }
  }

  const cleaned = cleanName(value);
  if (!cleaned) {
    input.value = '';
    hideSuggestions(kind);
    return true;
  }

  const result = addChip(kind, cleaned);
  hideSuggestions(kind);

  if (result.ok) {
    input.value = '';
    return true;
  }

  // Nom refusé (doublon, etc.) : on conserve le texte pour que l'utilisateur le corrige.
  input.value = cleaned;
  return false;
}

function handleChipKeydown(kind, event) {
  if (event.isComposing || combo[kind].composing) return;

  const config = CHIP_FIELDS[kind];
  const comboState = combo[kind];
  const listOpen = !config.list.hidden && comboState.suggestions.length > 0;

  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (!listOpen) {
      renderSuggestions(kind);
      if (config.list.hidden || combo[kind].suggestions.length === 0) return;
    }
    event.preventDefault();
    const count = combo[kind].suggestions.length;
    if (event.key === 'ArrowDown') {
      comboState.activeIndex = comboState.activeIndex < 0 ? 0 : (comboState.activeIndex + 1) % count;
    } else {
      comboState.activeIndex =
        comboState.activeIndex < 0 ? count - 1 : (comboState.activeIndex - 1 + count) % count;
    }
    updateActiveSuggestion(kind);
    return;
  }

  if (event.key === 'Enter') {
    event.preventDefault();
    if (!config.list.hidden && comboState.activeIndex >= 0 && comboState.suggestions[comboState.activeIndex]) {
      selectSuggestion(kind, comboState.activeIndex);
    } else {
      commitChipInput(kind);
    }
    return;
  }

  if (event.key === 'Escape' && !config.list.hidden) {
    event.preventDefault();
    hideSuggestions(kind);
  }
}

/* --------------------------------------------------------------------------
   Formulaire : état, mode création / édition
   -------------------------------------------------------------------------- */

function autoGrowComment() {
  const element = els.comment;
  element.style.height = 'auto';
  const nextHeight = element.scrollHeight;
  element.style.height = nextHeight > 0 ? `${nextHeight}px` : '';
}

function resetForm({ date = todayLocalISO(), keepDate = false } = {}) {
  if (!keepDate) els.dateInput.value = date;

  draft.result = null;
  draft.partner = [];
  draft.opponents = [];

  els.partnerInput.value = '';
  els.opponentsInput.value = '';
  els.comment.value = '';

  state.editingId = null;
  state.editingCreatedAt = null;

  updateResultButtons();
  renderChipField('partner');
  renderChipField('opponents');
  hideSuggestions('partner');
  hideSuggestions('opponents');
  clearAllErrors();
  autoGrowComment();
}

function applyModeUI() {
  const editing = state.mode === 'edit';
  els.formTitle.textContent = editing ? 'Modifier le match' : 'Nouveau match';
  els.formEyebrow.textContent = editing ? 'Édition' : 'Saisie';
  els.cancelEditBtn.hidden = !editing;
  els.deleteMatchBtn.hidden = !editing;
  els.saveBtn.textContent = editing ? 'Mettre à jour' : 'Enregistrer';
}

function beginNewMatch() {
  state.mode = 'create';
  state.editingId = null;
  state.editingCreatedAt = null;
  resetForm({ date: todayLocalISO() });
  applyModeUI();
}

function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function scrollToElement(element, block = 'center') {
  if (!element) return;
  element.scrollIntoView({
    block,
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  });
}

function focusInvalid(element) {
  element.focus({ preventScroll: true });
  scrollToElement(element, 'center');
}

function focusChipError(kind) {
  const config = CHIP_FIELDS[kind];
  if (config.input.hidden) {
    els.saveBtn.focus({ preventScroll: true });
  } else {
    config.input.focus({ preventScroll: true });
  }
  scrollToElement(config.field, 'center');
}

function createId() {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
    if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
      const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  } catch (error) {
    // Fallback ci-dessous.
  }
  return `match-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function showSaveFailure() {
  const message = "Impossible d'enregistrer : le stockage local est plein ou bloqué.";
  setFormError(message);
  showToast('Enregistrement impossible', 'error');
  scrollToElement(els.formError, 'center');
}

function handleSubmit(event) {
  event.preventDefault();
  clearFormError();

  const partnerOk = commitChipInput('partner');
  const opponentsOk = commitChipInput('opponents');

  const date = els.dateInput.value;
  const dateValid = isValidIsoDate(date);
  if (dateValid) {
    clearDateError();
  } else {
    setDateError('Choisissez une date valide.');
  }

  if (draft.result) {
    clearResultError();
  } else {
    setResultError('Choisissez Victoire ou Défaite.');
  }

  if (partnerOk) clearFieldError('partner');

  if (opponentsOk) {
    if (draft.opponents.length === 0) {
      setFieldError('opponents', 'Ajoutez au moins un adversaire.');
    } else {
      clearFieldError('opponents');
    }
  }

  // Ordre visuel des champs pour le focus sur la première erreur.
  if (!dateValid) {
    focusInvalid(els.dateInput);
    return;
  }
  if (!draft.result) {
    focusInvalid(els.winBtn);
    return;
  }
  if (!partnerOk) {
    focusChipError('partner');
    return;
  }
  if (!opponentsOk || draft.opponents.length === 0) {
    focusChipError('opponents');
    return;
  }

  if (state.storageUnavailable) {
    const message = 'Stockage local indisponible : ce match ne peut pas être enregistré sur cet appareil.';
    setFormError(message);
    showToast('Enregistrement impossible', 'error');
    scrollToElement(els.formError, 'center');
    return;
  }

  if (state.corruptRaw !== null) {
    const message = "Enregistrement bloqué : exportez ou réinitialisez d'abord les données locales illisibles.";
    setFormError(message);
    showToast('Enregistrement bloqué', 'error');
    scrollToElement(els.formError, 'center');
    return;
  }

  const comment = els.comment.value.trim();

  if (state.mode === 'edit') {
    const existing = state.matches.find((match) => match.id === state.editingId);
    if (!existing) {
      setFormError("Ce match n'existe plus dans l'historique.");
      return;
    }

    const updated = {
      id: existing.id,
      date,
      result: draft.result,
      partners: draft.partner.slice(),
      opponents: draft.opponents.slice(),
      comment,
      createdAt: state.editingCreatedAt || existing.createdAt,
    };
    const nextMatches = state.matches.map((match) => (match.id === updated.id ? updated : match));

    if (!commitMatches(nextMatches)) {
      showSaveFailure();
      return;
    }

    beginNewMatch();
    showView('history');
    showToast('Match mis à jour ✓');
    return;
  }

  const match = {
    id: createId(),
    date,
    result: draft.result,
    partners: draft.partner.slice(),
    opponents: draft.opponents.slice(),
    comment,
    createdAt: new Date().toISOString(),
  };

  if (!commitMatches([...state.matches, match])) {
    showSaveFailure();
    return;
  }

  // On vide le formulaire sauf la date, et on reste sur l'écran de saisie.
  resetForm({ keepDate: true });
  els.formTitle.focus({ preventScroll: true });
  window.scrollTo(0, 0);
  requestAnimationFrame(() => window.scrollTo(0, 0));
  showToast('Match enregistré ✓');
}

/* --------------------------------------------------------------------------
   Navigation entre les deux écrans
   -------------------------------------------------------------------------- */

function showView(view, { focus = true, scroll = true } = {}) {
  state.view = view;
  els.viewForm.hidden = view !== 'form';
  els.viewHistory.hidden = view !== 'history';
  els.saveBar.hidden = view !== 'form';
  els.body.dataset.view = view;

  const onForm = view === 'form';
  els.navNew.classList.toggle('is-active', onForm);
  els.navHistory.classList.toggle('is-active', !onForm);
  if (onForm) {
    els.navNew.setAttribute('aria-current', 'page');
    els.navHistory.removeAttribute('aria-current');
  } else {
    els.navHistory.setAttribute('aria-current', 'page');
    els.navNew.removeAttribute('aria-current');
  }

  if (onForm) {
    autoGrowComment();
  } else {
    renderHistory();
  }

  if (scroll) window.scrollTo(0, 0);

  if (focus) {
    const title = onForm ? els.formTitle : els.historyTitle;
    title.focus({ preventScroll: true });
  }
}

/* --------------------------------------------------------------------------
   Historique : bilan, groupes par date, édition
   -------------------------------------------------------------------------- */

function compareMatchesForDisplay(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  const timeA = Date.parse(a.createdAt) || 0;
  const timeB = Date.parse(b.createdAt) || 0;
  return timeB - timeA;
}

function groupMatchesByDate(matches) {
  const sorted = [...matches].sort(compareMatchesForDisplay);
  const groups = [];
  for (const match of sorted) {
    let group = groups[groups.length - 1];
    if (!group || group.date !== match.date) {
      group = { date: match.date, matches: [] };
      groups.push(group);
    }
    group.matches.push(match);
  }
  return groups;
}

function matchSummaryText(match) {
  const opponents = match.opponents.join(' & ');
  const partner = match.partners.length > 0 ? ` avec ${match.partners[0]}` : '';
  const verb = match.result === 'win' ? 'Victoire' : 'Défaite';
  return `${verb}${partner} contre ${opponents}`;
}

function buildDayGroup(group) {
  const section = document.createElement('section');
  section.className = 'day-group';

  const heading = document.createElement('h2');
  heading.className = 'day-heading';
  heading.id = `day-${group.date}`;
  heading.textContent = formatDayHeading(group.date);
  section.setAttribute('aria-labelledby', heading.id);

  const list = document.createElement('ul');
  list.className = 'match-list';

  for (const match of group.matches) {
    const item = document.createElement('li');

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'match-card';
    card.dataset.matchId = match.id;
    card.addEventListener('click', () => startEdit(match.id));

    const dot = document.createElement('span');
    dot.className = `match-dot match-dot--${match.result}`;
    dot.setAttribute('aria-hidden', 'true');

    const body = document.createElement('span');
    body.className = 'match-body';

    const line = document.createElement('span');
    line.className = 'match-line';

    const resultWord = document.createElement('span');
    resultWord.className = `match-result match-result--${match.result}`;
    resultWord.textContent = match.result === 'win' ? 'Victoire' : 'Défaite';

    const partner = match.partners.length > 0 ? ` avec ${match.partners[0]}` : '';
    const rest = `${partner} contre ${match.opponents.join(' & ')}`;

    line.append(resultWord, document.createTextNode(rest));
    body.appendChild(line);

    if (match.comment.trim() !== '') {
      const comment = document.createElement('span');
      comment.className = 'match-comment';
      comment.textContent = match.comment;
      body.appendChild(comment);
    }

    const chevron = document.createElement('span');
    chevron.className = 'match-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.textContent = '›';

    card.append(dot, body, chevron);
    item.appendChild(card);
    list.appendChild(item);
  }

  section.append(heading, list);
  return section;
}

function renderHistory() {
  const matches = state.matches;
  let wins = 0;
  let losses = 0;
  for (const match of matches) {
    if (match.result === 'win') wins += 1;
    else losses += 1;
  }

  const total = wins + losses;
  const percentage = total > 0 ? Math.round((wins / total) * 100) : 0;

  els.summaryRecord.textContent = `${wins} V - ${losses} D`;
  els.summaryPercent.textContent = `${percentage} %`;
  els.summaryBarFill.style.width = `${percentage}%`;

  const fragment = document.createDocumentFragment();
  for (const group of groupMatchesByDate(matches)) {
    fragment.appendChild(buildDayGroup(group));
  }
  els.historyGroups.replaceChildren(fragment);
  els.historyEmpty.hidden = matches.length > 0;
}

function startEdit(matchId) {
  const match = state.matches.find((item) => item.id === matchId);
  if (!match) {
    showToast('Match introuvable.', 'error');
    return;
  }

  state.mode = 'edit';
  state.editingId = match.id;
  state.editingCreatedAt = match.createdAt;

  draft.result = match.result;
  draft.partner = match.partners.slice();
  draft.opponents = match.opponents.slice();

  els.dateInput.value = match.date;
  els.comment.value = match.comment;
  els.partnerInput.value = '';
  els.opponentsInput.value = '';

  updateResultButtons();
  renderChipField('partner');
  renderChipField('opponents');
  hideSuggestions('partner');
  hideSuggestions('opponents');
  clearAllErrors();
  applyModeUI();

  showView('form', { focus: true, scroll: true });
}

/* --------------------------------------------------------------------------
   Confirmation (suppression, réinitialisation)
   -------------------------------------------------------------------------- */

function openConfirmDialog({ title, text, confirmLabel, action }) {
  state.confirmAction = action;
  els.confirmDialogTitle.textContent = title;
  els.confirmDialogText.textContent = text;
  els.confirmDialogBtn.textContent = confirmLabel;
  els.confirmDialog.returnValue = '';

  if (typeof els.confirmDialog.showModal === 'function') {
    els.confirmDialog.showModal();
    return;
  }

  // Très anciens navigateurs sans <dialog>.
  state.confirmAction = null;
  if (window.confirm(`${title}\n\n${text}`)) action();
}

function deleteEditingMatch() {
  const matchId = state.editingId;
  if (!matchId) return;

  const nextMatches = state.matches.filter((match) => match.id !== matchId);
  if (!commitMatches(nextMatches)) {
    showToast('Suppression impossible : stockage local inaccessible.', 'error');
    return;
  }

  beginNewMatch();
  showView('history');
  showToast('Match supprimé');
}

function resetCorruptStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, '[]');
  } catch (error) {
    showToast('Réinitialisation impossible : stockage local inaccessible.', 'error');
    return;
  }

  state.matches = [];
  state.corruptRaw = null;
  state.storageUnavailable = false;
  clearFormError();
  refreshStorageAlert();
  beginNewMatch();
  renderHistory();
  if (state.view === 'history') showView('history', { focus: false, scroll: false });
  showToast('Données réinitialisées');
}

/* --------------------------------------------------------------------------
   Export / import / copie en texte
   -------------------------------------------------------------------------- */

function setDataStatus(message, isError = false) {
  if (!message) {
    els.dataStatus.textContent = '';
    els.dataStatus.classList.remove('is-error');
    els.dataStatus.hidden = true;
    return;
  }
  els.dataStatus.textContent = message;
  els.dataStatus.classList.toggle('is-error', isError);
  els.dataStatus.hidden = false;
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function formatMatchLine(match) {
  const opponents = match.opponents.join(' & ');
  let line;

  if (match.result === 'win') {
    line = match.partners.length > 0 ? `Win with ${match.partners[0]} vs. ${opponents}` : `Win vs. ${opponents}`;
  } else {
    line =
      match.partners.length > 0
        ? `Loss with ${match.partners[0]} against ${opponents}`
        : `Loss against ${opponents}`;
  }

  const comment = match.comment.replace(/\s+/g, ' ').trim();
  if (comment) line += ` (${comment})`;

  return line;
}

// Format demandé, groupé par date (la plus récente en haut) :
//   mar 15 déc
//   Loss with Axel against Raymond & N. Berkouk (commentaire)
//   Win with Jeanne vs. Raymond & Emma (commentaire)
function buildHistoryText() {
  return groupMatchesByDate(state.matches)
    .map((group) => {
      const lines = [formatDayHeader(group.date), ...group.matches.map(formatMatchLine)];
      return lines.join('\n');
    })
    .join('\n\n');
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      // Fallback ci-dessous.
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '0';
  textarea.style.width = '1px';
  textarea.style.height = '1px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);

  let copied = false;
  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    copied = document.execCommand('copy');
  } catch (error) {
    copied = false;
  }
  textarea.remove();
  return copied;
}

function handleExportJson() {
  try {
    const json = JSON.stringify(state.matches, null, 2);
    downloadFile(`badminton-matchs-${todayLocalISO()}.json`, json, 'application/json');
  } catch (error) {
    setDataStatus("Export impossible : le téléchargement n'a pas pu démarrer.", true);
    showToast('Export impossible', 'error');
    return;
  }

  const total = state.matches.length;
  const message =
    total === 0
      ? 'Export JSON téléchargé (historique vide).'
      : `Export JSON téléchargé (${total} ${pluralize(total, 'match')}).`;
  setDataStatus(message);
  showToast('Export JSON téléchargé ✓');
}

function handleRawExport() {
  if (state.corruptRaw === null) return;
  try {
    downloadFile(`badminton-donnees-brutes-${todayLocalISO()}.txt`, state.corruptRaw, 'text/plain;charset=utf-8');
  } catch (error) {
    showToast('Export brut impossible', 'error');
    return;
  }
  showToast('Données brutes exportées ✓');
}

function applyImport(choice) {
  const imported = state.pendingImport;
  state.pendingImport = null;
  if (!Array.isArray(imported)) return;

  if (choice === 'merge') {
    const existingIds = new Set(state.matches.map((match) => match.id));
    const toAdd = imported.filter((match) => !existingIds.has(match.id));
    const skipped = imported.length - toAdd.length;
    const nextMatches = [...state.matches, ...toAdd];

    if (!commitMatches(nextMatches)) {
      const message = "Import annulé : impossible d'écrire dans le stockage local.";
      setDataStatus(message, true);
      showToast('Import impossible', 'error');
      return;
    }

    let message = `Import terminé : ${toAdd.length} ${pluralize(toAdd.length, 'match ajouté', 'matchs ajoutés')}`;
    if (skipped > 0) {
      message += `, ${skipped} ${pluralize(skipped, 'ignoré', 'ignorés')} (déjà présents)`;
    }
    message += '.';
    setDataStatus(message);
    renderHistory();
    showToast(`Import terminé : ${toAdd.length} ${pluralize(toAdd.length, 'ajouté', 'ajoutés')}`);
    return;
  }

  if (choice === 'replace') {
    const nextMatches = imported.slice();
    if (!commitMatches(nextMatches)) {
      const message = "Import annulé : impossible d'écrire dans le stockage local.";
      setDataStatus(message, true);
      showToast('Import impossible', 'error');
      return;
    }

    const total = nextMatches.length;
    const message = `Historique remplacé : ${total} ${pluralize(total, 'match importé', 'matchs importés')}.`;
    setDataStatus(message);
    renderHistory();
    showToast(`Historique remplacé (${total} ${pluralize(total, 'match')})`);
  }
}

function openImportDialog(matches) {
  state.pendingImport = matches;

  const existingIds = new Set(state.matches.map((match) => match.id));
  const newCount = matches.filter((match) => !existingIds.has(match.id)).length;
  const duplicateCount = matches.length - newCount;
  const total = matches.length;
  const existingTotal = state.matches.length;

  let mergeSentence = `Fusionner ajoute ${newCount} ${pluralize(newCount, 'nouveau match', 'nouveaux matchs')}`;
  if (duplicateCount > 0) {
    mergeSentence += ` et ignore ${duplicateCount} ${pluralize(duplicateCount, 'match déjà présent', 'matchs déjà présents')}`;
  }
  mergeSentence += '.';

  const replaceSentence =
    existingTotal === 0
      ? "Remplacer tout repart de cet historique vide et importe le fichier."
      : `Remplacer tout remplace les ${existingTotal} ${pluralize(existingTotal, 'match')} actuellement enregistrés par le contenu du fichier.`;

  els.importDialogText.textContent =
    `Le fichier contient ${total} ${pluralize(total, 'match valide', 'matchs valides')}. ` +
    `${mergeSentence} ${replaceSentence}`;

  if (typeof els.importDialog.showModal !== 'function') {
    state.pendingImport = null;
    setDataStatus("Import impossible : ce navigateur ne prend pas en charge la boîte de confirmation.", true);
    showToast('Import impossible', 'error');
    return;
  }

  els.importDialog.returnValue = '';
  els.importDialog.showModal();
}

async function handleImportFile(event) {
  const input = event.target;
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;

  let text;
  try {
    text = await file.text();
  } catch (error) {
    setDataStatus("Import refusé : impossible de lire le fichier.", true);
    showToast('Import refusé : lecture impossible', 'error');
    return;
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    setDataStatus("Import refusé : le fichier n'est pas un JSON valide.", true);
    showToast('Import refusé : JSON invalide', 'error');
    return;
  }

  const validated = validateMatches(parsed);
  if (!validated.ok) {
    setDataStatus(`Import refusé : ${validated.error}`, true);
    showToast('Import refusé : format invalide', 'error');
    return;
  }

  if (state.corruptRaw !== null || state.storageUnavailable) {
    showToast('Import impossible : stockage local bloqué.', 'error');
    return;
  }

  openImportDialog(validated.matches);
}

async function handleCopyText() {
  if (state.matches.length === 0) {
    setDataStatus('Aucun match à copier pour le moment.');
    showToast('Aucun match à copier');
    return;
  }

  const text = buildHistoryText();
  const copied = await copyTextToClipboard(text);

  if (copied) {
    setDataStatus('Historique copié dans le presse-papiers.');
    showToast('Historique copié ✓');
  } else {
    setDataStatus("Copie impossible : le presse-papiers n'est pas accessible.", true);
    showToast('Copie impossible', 'error');
  }
}

/* --------------------------------------------------------------------------
   Événements
   -------------------------------------------------------------------------- */

function bindChipEvents(kind) {
  const config = CHIP_FIELDS[kind];
  const input = config.input;
  const comboState = combo[kind];

  input.addEventListener('input', () => {
    if (comboState.composing) return;
    handleChipInput(kind);
  });

  input.addEventListener('keydown', (event) => handleChipKeydown(kind, event));

  input.addEventListener('focus', () => {
    renderSuggestions(kind);
  });

  input.addEventListener('blur', () => {
    commitChipInput(kind);
    hideSuggestions(kind);
  });

  input.addEventListener('compositionstart', () => {
    comboState.composing = true;
  });

  input.addEventListener('compositionend', () => {
    comboState.composing = false;
    handleChipInput(kind);
  });

  config.field.addEventListener('click', (event) => {
    if (event.target.closest('button')) return;
    if (!input.hidden) input.focus();
  });

  let lastPointerPick = 0;

  const pickOption = (event, fromPointer) => {
    const option = event.target.closest('[role="option"]');
    if (!option || !config.list.contains(option)) return;
    if (fromPointer) {
      event.preventDefault();
      lastPointerPick = Date.now();
    } else if (Date.now() - lastPointerPick < 700) {
      return;
    }
    const index = Number(option.dataset.index);
    selectSuggestion(kind, index);
  };

  // pointerdown + preventDefault : le champ garde le focus, donc pas de blur
  // avant la sélection (important sur iOS).
  config.list.addEventListener('pointerdown', (event) => pickOption(event, true));
  config.list.addEventListener('click', (event) => pickOption(event, false));
}

function handleViewportResize() {
  if (state.view !== 'form') return;
  autoGrowComment();
  for (const kind of ['partner', 'opponents']) {
    if (!CHIP_FIELDS[kind].list.hidden) keepComboInView(kind);
  }
}

function bindEvents() {
  // Résultat
  for (const button of [els.winBtn, els.lossBtn]) {
    button.addEventListener('click', () => {
      draft.result = button.dataset.result;
      updateResultButtons();
      clearResultError();
      clearFormError();
    });
  }

  // Date et commentaire
  els.dateInput.addEventListener('input', () => {
    if (isValidIsoDate(els.dateInput.value)) clearDateError();
    clearFormError();
  });
  els.dateInput.addEventListener('change', () => {
    if (isValidIsoDate(els.dateInput.value)) clearDateError();
    clearFormError();
  });
  els.comment.addEventListener('input', () => {
    autoGrowComment();
    clearFormError();
  });

  // Champs à chips
  bindChipEvents('partner');
  bindChipEvents('opponents');

  // Formulaire
  els.form.addEventListener('submit', handleSubmit);

  // Navigation
  els.navNew.addEventListener('click', () => {
    if (state.view === 'history') {
      if (state.mode === 'edit') beginNewMatch();
      showView('form');
      return;
    }
    if (state.mode === 'edit') beginNewMatch();
    window.scrollTo(0, 0);
    els.formTitle.focus({ preventScroll: true });
  });

  els.navHistory.addEventListener('click', () => {
    if (state.view === 'history') {
      window.scrollTo(0, 0);
      els.historyTitle.focus({ preventScroll: true });
      return;
    }
    showView('history');
  });

  els.emptyNewBtn.addEventListener('click', () => {
    if (state.mode === 'edit') beginNewMatch();
    showView('form');
  });

  els.cancelEditBtn.addEventListener('click', () => {
    beginNewMatch();
    showView('history');
  });

  // Suppression
  els.deleteMatchBtn.addEventListener('click', () => {
    if (state.mode !== 'edit' || !state.editingId) return;
    const match = state.matches.find((item) => item.id === state.editingId);
    const summary = match ? `« ${matchSummaryText(match)} »` : 'Ce match';
    openConfirmDialog({
      title: 'Supprimer ce match ?',
      text: `${summary} sera définitivement supprimé de cet appareil.`,
      confirmLabel: 'Supprimer',
      action: deleteEditingMatch,
    });
  });

  els.confirmDialog.addEventListener('close', () => {
    const action = state.confirmAction;
    state.confirmAction = null;
    if (els.confirmDialog.returnValue === 'confirm' && typeof action === 'function') {
      action();
    }
  });

  // Données locales corrompues
  els.rawExportBtn.addEventListener('click', handleRawExport);

  els.resetStorageBtn.addEventListener('click', () => {
    openConfirmDialog({
      title: 'Réinitialiser les données ?',
      text: "Le contenu illisible sera supprimé définitivement de cet appareil. Si vous ne l'avez pas encore exporté, annulez et utilisez « Exporter le JSON brut ».",
      confirmLabel: 'Réinitialiser',
      action: resetCorruptStorage,
    });
  });

  // Sauvegarde / restauration
  els.exportBtn.addEventListener('click', handleExportJson);

  els.importBtn.addEventListener('click', () => {
    els.importFile.value = '';
    els.importFile.click();
  });

  els.importFile.addEventListener('change', handleImportFile);

  els.importDialog.addEventListener('close', () => {
    const choice = els.importDialog.returnValue;
    if (choice === 'merge' || choice === 'replace') {
      applyImport(choice);
    } else {
      state.pendingImport = null;
    }
  });

  els.copyBtn.addEventListener('click', handleCopyText);

  // Clavier mobile : la liste de suggestions reste visible dans le viewport visuel.
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      requestAnimationFrame(handleViewportResize);
    });
  }
  window.addEventListener('resize', handleViewportResize);
  window.addEventListener('orientationchange', () => {
    setTimeout(handleViewportResize, 150);
  });
}

/* --------------------------------------------------------------------------
   Service worker et démarrage
   -------------------------------------------------------------------------- */

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  const register = () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('Service worker non enregistré :', error);
    });
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

function init() {
  requestPersistentStorage();
  readStoredMatches();
  refreshStorageAlert();
  resetForm({ date: todayLocalISO() });
  applyModeUI();
  bindEvents();
  renderHistory();
  showView('form', { focus: false, scroll: false });
  registerServiceWorker();
}

init();




