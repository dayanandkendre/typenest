export function displayText(value, fallback = '') {
  if (typeof value === 'string' && value) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback;
}

export function textElement(tag, classes, text = '') {
  const element = document.createElement(tag);
  element.className = classes;
  element.textContent = text;
  return element;
}

export function photoUrl(value) {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

export function avatar(value, classes, fallbackText, fallbackClasses = '') {
  const url = photoUrl(value);
  if (!url) return textElement('span', fallbackClasses, fallbackText);
  const image = textElement('img', classes);
  image.alt = '';
  image.referrerPolicy = 'no-referrer';
  image.src = url;
  return image;
}

export function sessionRow(session) {
  const row = textElement('div', 'py-3 flex items-center justify-between');
  const label = textElement('span', 'text-slate-400');
  label.append(textElement('i', 'fa-regular fa-clock mr-2'), displayText(session.preset, 'Classic Test'));
  const speed = textElement('span', 'text-indigo-400 font-bold text-sm');
  speed.append(
    displayText(session.wpm, '—') + ' WPM ',
    textElement('span', 'text-emerald-400 text-xs font-normal',
      '(' + displayText(session.accuracy, '—') + '% Accuracy)')
  );
  row.append(label, speed);
  return row;
}

export function leaderboardRow(record, rank, badge, badgeClass, currentUser = false) {
  const row = textElement('tr', currentUser
    ? 'bg-indigo-950/40 text-indigo-200 border-l-4 border-indigo-500'
    : 'hover:bg-slate-800/40 transition');
  const rankCell = textElement('td', 'py-3.5 px-6 font-bold flex items-center gap-2');
  rankCell.append(rank === 1 ? textElement('i', 'fa-solid fa-crown text-amber-400 text-sm') : '#' + rank);
  const nameCell = textElement('td', 'py-3.5 px-6 font-sans font-medium text-white flex items-center gap-2.5');
  nameCell.append(
    avatar(record.photoURL, 'w-6 h-6 rounded-full object-cover', 'TN',
      'w-6 h-6 rounded-full bg-indigo-600 text-[10px] flex items-center justify-center font-bold'),
    textElement('span', '', displayText(record.name, 'Anonymous Typist') + (currentUser ? ' (You)' : ''))
  );
  const badgeCell = textElement('td', 'py-3.5 px-6 text-right');
  badgeCell.append(textElement('span',
    'px-2.5 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider border ' + badgeClass, badge));
  row.append(
    rankCell,
    nameCell,
    textElement('td', 'py-3.5 px-6 text-slate-400 font-sans text-xs', displayText(record.preset, 'Classic Test')),
    textElement('td', 'py-3.5 px-6 text-right font-extrabold text-indigo-400 text-base', displayText(record.wpm, '—')),
    textElement('td', 'py-3.5 px-6 text-right text-emerald-400', displayText(record.accuracy, '—') + '%'),
    badgeCell
  );
  return row;
}
