import './style.css';
import { Leaderboard, dayKey, type ScoreEntry } from './engine/leaderboard';
import { openChannel, type LiveMessage } from './ui/sync';
import { loadSettings } from './ui/settings';

const board = new Leaderboard(localStorage);
const $ = (id: string) => document.getElementById(id)!;
const fmt = (n: number) => n.toLocaleString('en-US');
let highlightAt = 0;

function row(e: ScoreEntry, i: number, fresh: boolean): string {
  const ms = e.medianReactionMs === null ? '—' : `${Math.round(e.medianReactionMs)} ms`;
  return `<li class="${i < 3 ? 'podium p' + (i + 1) : ''} ${fresh ? 'fresh' : ''}">
    <span class="pos">${i + 1}</span><span class="ini">${e.initials}</span>
    <span class="title">${e.title}</span><span class="ms">${ms}</span><span class="pts">${fmt(e.score)}</span></li>`;
}

function render() {
  const now = Date.now();
  const day = dayKey(now);
  const settings = loadSettings();
  $('event').textContent = `${settings.eventName.toUpperCase()} · ESPORTS BOOTH CHALLENGE`;
  $('date').textContent = new Date(now).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  const top = board.top(settings.topN, day);
  $('top').innerHTML = top.length
    ? top.map((e, i) => row(e, i, e.at === highlightAt)).join('')
    : '<li class="empty">No runs yet today. Be the first on the board.</li>';
  const best = board.top(1)[0];
  $('best').textContent = best ? `${best.initials} · ${fmt(best.score)}` : '—';
  const today = board.top(100000, day);
  $('count').textContent = `${today.length} run${today.length === 1 ? '' : 's'}`;
  const avg = today.length ? Math.round(today.reduce((a, e) => a + e.score, 0) / today.length) : 0;
  $('avg').textContent = today.length ? `average ${fmt(avg)} pts` : '';
}

function toast(text: string) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  setTimeout(() => (t.hidden = true), 4000);
}

openChannel((m: LiveMessage) => {
  if (m.type === 'live') {
    $('live').classList.add('on');
    $('live-score').textContent = fmt(m.score);
    const mins = (m.remainingMs / 1000).toFixed(0);
    $('live-meta').textContent = `${m.phase} · ${mins}s left · on pace for #${m.paceRank}${m.streak >= 2 ? ` · streak x${m.streak}` : ''}`;
    $('live-call').textContent = m.call ? `“${m.call}”` : '';
  } else if (m.type === 'screen' && m.screen === 'attract') {
    $('live').classList.remove('on');
    $('live-score').textContent = '—';
    $('live-meta').textContent = 'Waiting for the next player';
    $('live-call').textContent = '';
  } else if (m.type === 'saved') {
    highlightAt = m.entry.at;
    render();
    if (m.rank === 0) toast(`NEW #1 TODAY · ${m.entry.initials} · ${fmt(m.entry.score)}`);
  } else if (m.type === 'cleared') {
    render();
  }
});

// Fallbacks: another tab writing localStorage, and a slow refresh for the midnight rollover.
addEventListener('storage', render);
setInterval(render, 5000);
render();
