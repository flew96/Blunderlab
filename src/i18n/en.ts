import type { Fact } from '../chess/explain.ts'
import type { ImportProblem } from '../chess/pgn.ts'
import { formatScore } from '../chess/score.ts'
import type { Messages } from './ru.ts'

const NAME: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

function gained(gain: number): string {
  if (gain >= 8) return 'the queen'
  if (gain >= 5) return 'a rook'
  if (gain >= 3) return 'a piece'
  return gain === 2 ? 'two pawns or the exchange' : 'a pawn'
}

const importErrors: Record<ImportProblem, (detail: string) => string> = {
  badMove: (move) => `The move “${move}” is impossible in this position. Check the game text.`,
  badPgn: () => 'Could not read this PGN. It needs moves like “1. e4 e5 2. Nf3 Nc6”.',
  variant: (name) => `The variant “${name}” is not supported, only standard chess.`,
  noMoves: () => 'There are no moves in this text.',
  notFound: (name) => `Player ${name} was not found. Check the username.`,
  noGames: () => 'This player has no standard chess games.',
  tooMany: () => 'The site asks to slow down: too many requests. Try again in a minute.',
  network: (site) => `${site} is not responding. Check your connection and try again.`,
  chesscomLink: () =>
    'Chess.com does not share games by link. Find the game by username, or copy its PGN from Share.',
  badImage: () => 'Could not open this image. PNG, JPG and WebP work.',
}

function fact(f: Fact): string {
  switch (f.k) {
    case 'checkmate':
      return 'Checkmate. The game is over.'
    case 'sacrifice': {
      const what = `The ${NAME[f.piece]} sacrifice on ${f.square}`
      if (f.mate) return `${what} forces mate in ${f.mate}.`
      return f.winning ? `${what} works, and the position is winning.` : `${what} works and keeps the balance.`
    }
    case 'only':
      return f.second
        ? `The only move that holds ${formatScore(f.score)}. The next best, ${f.second.san}, gives ${formatScore(f.second.score)}.`
        : 'The only move that holds the evaluation.'
    case 'trick': {
      const { trick, reply } = f
      const what = trick.k === 'sacrifice' ? `The ${NAME[trick.piece]} sacrifice on ${trick.square} is not the strongest, but it is easy to go wrong against.`
        : trick.k === 'mateThreat' ? `This threatens mate with ${trick.san}.`
        : trick.k === 'attack' ? `This attacks the ${NAME[trick.piece]} on ${trick.square}.`
        : trick.a === trick.b ? `This attacks two ${NAME[trick.a]}s at once.` : `This attacks the ${NAME[trick.a]} and the ${NAME[trick.b]} at once.`
      return reply ? `${what} ${trick.k === 'sacrifice' ? 'The right answer is' : 'There is only one good answer:'} ${reply}.` : what
    }
    case 'top':
      return 'The engine would play the same.'
    case 'near':
      return `Almost as good as ${f.san}, the engine’s first choice.`
    case 'fine':
      return `A normal move, but ${f.san} is a little more accurate.`
    case 'theory':
      return 'A known opening move.'
    case 'forced':
      return 'There are no other legal moves.'
    case 'swing':
      return `The evaluation went from ${formatScore(f.from)} to ${formatScore(f.to)}.`
    case 'getsMated':
      return f.n === 1 ? `The opponent mates next move with ${f.san}.` : `The opponent has mate in ${f.n}, starting with ${f.san}.`
    case 'hangs':
      return `The ${NAME[f.piece]} on ${f.square} is undefended, and ${f.san} takes it.`
    case 'losesAt':
      return `After ${f.san} the opponent wins material on ${f.square}.`
    case 'fork':
      return f.a === f.b ? `${f.san} attacks two ${NAME[f.a]}s at once.` : `${f.san} attacks the ${NAME[f.a]} and the ${NAME[f.b]} at once.`
    case 'losesMaterial':
      return `After ${f.san} the opponent wins ${gained(f.gain)} in a few moves.`
    case 'missedMate':
      return f.n === 1 ? `There was mate in one: ${f.san}.` : `There was mate in ${f.n}, starting with ${f.san}.`
    case 'missedCapture':
      return `${f.san} is stronger and wins a ${NAME[f.piece]}.`
    case 'missedFork':
      return f.a === f.b ? `${f.san} is stronger, with a double attack.` : `${f.san} is stronger, hitting the ${NAME[f.a]} and the ${NAME[f.b]} at once.`
    case 'missedMaterial':
      return `${f.san} is stronger and goes on to win ${gained(f.gain)}.`
    case 'stronger':
      return `${f.san} is stronger.`
  }
}

export const en: Messages = {
  locale: 'en',
  title: 'Blunderlab: free chess game review',
  nav: { new: 'New review', language: 'Language', toLight: 'Light theme', toDark: 'Dark theme', profile: 'Profile' },
  home: {
    title: 'Review a game',
    saved: 'My games',
    remove: 'Delete review',
    unfinished: 'unfinished',
    search: 'Search by username',
    notFound: (name) => `No games with “${name}”`,
    empty: 'Your reviews will show up here. Search by an opponent’s username to find any of your games from the site.',
    found: (n) => `${n} ${n === 1 ? 'game' : 'games'} found`,
    meetings: (name, score) => `Games against ${name}: ${score}`,
    searched: (n, total) => `Searching your last ${n.toLocaleString('en')}${total > n ? ` of ${total.toLocaleString('en')}` : ''} games`,
    linkHint: 'To search all your Chess.com and Lichess games,',
    linkHintLink: 'link your username',
  },
  profiles: {
    title: 'Chess profiles',
    why: 'Your username tells the site which games are yours: it counts them in your stats and turns the board your way.',
    link: 'Link',
    checking: 'Checking…',
    unlink: 'Unlink',
  },
  stats: {
    results: 'Results',
    recent: (n, total) => `last ${n.toLocaleString('en')} of ${total.toLocaleString('en')} games`,
    loading: 'Loading games…',
    more: 'Load older games',
    refresh: 'Refresh',
    delayed: 'New Chess.com games can take half an hour or more to arrive',
    since: (date) => `Not all games before ${date} are loaded`,
    speed: 'Time control',
    anySpeed: 'Any time control',
    period: 'Period',
    periods: { all: 'All time', week: 'Past week', month: 'Past month', year: 'Past year' },
    noneFiltered: 'No such games among the loaded ones',
    noneFilteredReviewed: 'None of the selected games have been reviewed',
    rating: 'Rating',
    ratingPool: 'Which rating to show',
    ratingChange: (diff, n) => `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${Math.abs(diff)} over ${n.toLocaleString('en')} games`,
    ratingChart: (from, to) => `Rating chart: from ${from} to ${to}`,
    peak: (rating, date) => `Peak ${rating}, ${date}`,
    empty: 'This player has no games yet',
    points: 'score',
    reviewed: (n) => `Based on ${n} reviewed ${n === 1 ? 'game' : 'games'}`,
    noneReviewed: 'Accuracy, mistakes and game phases come from the engine. Review at least one of your games and they will show up here.',
    games: (n) => `${n.toLocaleString('en')} ${n === 1 ? 'game' : 'games'}`,
    outcomes: {
      win: (n) => `${n} won`,
      draw: (n) => `${n} drawn`,
      loss: (n) => `${n} lost`,
    },
    as: { w: 'As White', b: 'As Black' },
    chart: 'Accuracy by game',
    chartHint: (n) => `Each dot is a game, the line is the average of the last ${n}`,
    average: 'average',
    weak: 'What causes mistakes',
    errors: (n) => `${n} ${n === 1 ? 'mistake' : 'mistakes'}`,
    example: (opponent, move) => `${opponent}, move ${move}`,
    moves: 'Moves',
    total: 'Total',
    perGame: 'Per game',
    openings: 'Openings',
    gamesShort: 'Games',
    score: 'Score',
    partial: (n, all) => `Moves and phases are based on ${n} of ${all} reviewed games`,
  },
  source: {
    label: 'Where the game comes from',
    site: 'Site',
    image: 'Board screenshot',
    orDrop: 'or drop a file',
    late: (time) => `The game that ended at ${time} has not arrived from Chess.com yet. This can take more than half an hour.`,
    username: (site) => `${site} username`,
    show: 'Show games',
    loading: 'Loading…',
    more: 'Show more',
    paste: 'PGN, FEN or a Lichess game link',
    placeholder: '1. e4 e5 2. Nf3 Nc6 3. Bb5 …',
    analyze: 'Review',
    openFile: 'Open a file',
    several: (n) => `The file has ${n} games. Which one do you want to review?`,
    setUp: 'Set up the pieces by hand',
    recognizing: 'Recognizing the position…',
    loadingModel: 'Loading the neural network, only needed once…',
    win: 'won',
    loss: 'lost',
    draw: 'draw',
  },
  speed: { bullet: 'bullet', blitz: 'blitz', rapid: 'rapid', classical: 'classical', daily: 'correspondence' },
  side: { w: 'White', b: 'Black' },
  review: {
    progress: (done, total) => `Positions checked: ${done} of ${total}`,
    cancel: 'Stop',
    failed: 'The engine did not start. Reload the page or try another browser.',
    retry: 'Try again',
    report: 'Report',
    moves: 'Moves',
    practice: 'Fix your mistakes',
    accuracy: 'Accuracy',
    fix: 'Go through the mistakes',
    look: 'Go through the moves',
    deeper: 'Check deeper',
    byPhase: 'Accuracy by phase',
    opening: 'Opening',
    bookUntil: (move) => `known theory up to ${move}`,
    start: 'Starting position',
    better: 'Better was',
    showLine: 'Show on the board',
    engine: 'Engine',
    depth: (n) => `depth ${n}`,
    thinking: 'thinking…',
    instead: (move) => `instead of ${move}`,
    removeLine: 'Delete this line',
    engineOff: 'Turn the engine on to check this move',
    meanwhile: 'You can already browse and try moves',
    back: 'Back to the game',
    tryMove: 'Drag a piece, or tap it, to test your own move',
    copyPgn: 'Copy PGN',
    downloadPgn: 'Download PGN',
    downloadHint: 'With evaluations, marks and your lines',
    copied: 'Copied',
    chart: 'Evaluation by move',
    time: 'Time per move',
    seconds: (n) => (n < 60 ? `${n < 10 ? n.toFixed(1) : Math.round(n)} s` : `${Math.floor(n / 60)} min ${Math.round(n % 60)} s`),
    showMoves: (label) => `Show moves: ${label}`,
    gameNotFound: 'This review is not in your browser. It may have been deleted.',
    goHome: 'Review a new game',
  },
  share: {
    copy: 'Copy link',
    hint: 'Anyone can open the review with it. The whole review is inside the link, nothing is sent to a server.',
    copied: 'Link copied',
    broken: 'This review link is damaged. It may not have been copied in full.',
  },
  departure: {
    forgot: 'You left the line you had learned:',
    own: 'You were the first to leave theory:',
    opponent: 'Your opponent was the first to leave theory:',
    expected: (moves) => `Usual here: ${moves.join(', ')}.`,
    repeat: 'Review this line',
    learn: 'Learn this line',
  },
  controls: {
    first: 'To the start',
    prev: 'Previous move',
    next: 'Next move',
    last: 'To the end',
    flip: 'Flip the board',
    soundOn: 'Turn sound on',
    soundOff: 'Turn sound off',
    prevError: 'Previous mistake',
    nextError: 'Next mistake',
  },
  practice: {
    task: (played) => `The game went ${played}. Find a stronger move.`,
    counter: (i, n) => `Position ${i} of ${n}`,
    checking: 'Checking the move…',
    right: (san) => `${san} is right, the best move`,
    close: (san, best) => `${san} works too. The engine prefers ${best}.`,
    wrong: (san) => `${san} does not solve the problem. Try again.`,
    shown: (best) => `The best move is ${best}`,
    hint: 'Hint',
    hinted: (piece) => `Move the ${NAME[piece]}`,
    show: 'Show the move',
    next: 'Next position',
    again: 'Start over',
    none: 'This side made no mistakes',
    done: (solved, n) => `Done. Solved without help: ${solved} of ${n}.`,
  },
  batch: {
    title: 'Review recent games',
    waiting: (n) => `${n.toLocaleString('en')} not reviewed`,
    why: 'The more games you review, the more accurate the stats below and the more puzzles you get from your mistakes.',
    count: 'How many games',
    last: (n) => `Up to ${n} games`,
    strength: 'Review depth',
    normal: 'Normal',
    fast: 'Fast',
    fastHint: 'Several times faster, but less precise',
    start: (n) => `Review ${n} ${n === 1 ? 'game' : 'games'}`,
    progress: (done, total) => `${done} of ${total} reviewed`,
    pause: 'Pause',
    resume: 'Resume',
    background: 'You can open other pages of the site, but keep this tab open. Finished reviews are already saved.',
    done: (n) => `Done, games: ${n}.`,
    toPuzzles: 'Solve puzzles from them',
    full: 'There is no room for more reviews. Delete games you do not need on the home page, or sign in: an account holds 500.',
  },
  puzzles: {
    nav: 'Puzzles',
    title: 'Puzzles from your games',
    how: 'These are the positions where you went wrong. Find a stronger move. A solved puzzle comes back tomorrow and then less and less often, an unsolved one comes back next time.',
    empty: 'Puzzles come from reviewed games. Link your username and review several recent games at once.',
    toProfile: 'Go to profile',
    today: (n) => `${n} ${n === 1 ? 'puzzle' : 'puzzles'} for now`,
    nothing: 'Nothing to solve right now. New puzzles appear after you review more games.',
    start: 'Solve',
    byReason: 'By cause of the mistake',
    solved: (n, all) => `${n} of ${all} solved`,
    train: 'Solve puzzles like these',
    more: 'Keep solving',
    back: 'Back to all puzzles',
    open: 'Open the game at this move',
    failed: 'Could not load the games for these puzzles. Check your connection and try again.',
  },
  openings: {
    nav: 'Openings',
    title: 'Opening training',
    how: 'The site first shows a new line with arrows, then you play it from memory. To make it stick, you review it tomorrow and then less and less often.',
    local: 'Without an account your progress is kept only in this browser.',
    loading: 'Loading openings…',
    failed: 'Could not load the openings. Check your connection and try again.',
    unknown: 'There are no lines for this opening',
    search: 'Opening or line',
    notFound: (query) => `Nothing found for “${query}”`,
    yours: 'You play',
    all: 'All openings',
    linkHint: 'To see the openings from your own games here,',
    as: { w: 'as White', b: 'as Black' },
    lines: (n) => `${n} ${n === 1 ? 'line' : 'lines'}`,
    due: (n) => `${n} ${n === 1 ? 'line' : 'lines'} to review`,
    dueShort: (n) => `${n} to review`,
    review: 'Review',
    nothingDue: 'Nothing to review right now',
    playAs: 'Play as',
    learned: (n, all) => `${n} of ${all} learned`,
    count: (n, all) => `${n} of ${all}`,
    train: 'Start training',
    back: 'Back to the lines',
    backToAll: 'Back to all openings',
    left: (n) => `Left: ${n}`,
    follow: 'Play the move shown by the arrow',
    yourMove: 'Your move',
    wrong: (san) => `${san} does not fit here. Try again.`,
    wrongShown: (san) => `${san} does not fit here, follow the arrow`,
    other: (san, name) => (name ? `${san} leads to another line: ${name}` : `${san} leads to another line`),
    skip: 'I know this line',
    seen: 'Now play it from memory',
    recall: 'Play from memory',
    clean: (when) => `No mistakes. Review it ${when}.`,
    slipped: 'Play it again to remember it',
    again: 'Again',
    next: 'Next line',
    finish: 'Finish',
    done: (clean, n) => `Done. Without mistakes or hints: ${clean} of ${n}.`,
    analyze: 'Open in analysis',
    practice: 'Train this opening',
  },
  editor: {
    title: 'Set up a position',
    fromImage: 'Check the position',
    hint: 'Drag a piece onto the board, or pick it and tap a square. Drag a piece off the board to remove it.',
    erase: 'Remove a piece',
    turn: 'To move',
    bottom: 'At the bottom',
    castling: 'Castling',
    enPassant: 'En passant',
    noEnPassant: 'None',
    badFen: 'This is not a FEN, the board did not change',
    analyze: 'Analyze the position',
    reset: 'As in the image',
    clear: 'Clear',
    initial: 'Starting position',
    original: 'Your screenshot',
    noGrid: 'The edges of the board were not found, so the whole image was read as the board. Try cropping the screenshot to the board.',
    doubtful: (squares) => `The neural network is unsure about ${squares}. They are marked in red.`,
  },
  position: {
    title: 'Position analysis',
    edit: 'Edit the position',
    copyFen: 'Copy FEN',
    downloadPgn: 'Download PGN',
    openLichess: 'Open on Lichess',
    openChesscom: 'Open on Chess.com',
    over: { checkmate: 'Checkmate', stalemate: 'Stalemate, a draw', draw: 'Draw' },
    badFen: 'This position is impossible',
  },
  play: {
    title: 'Play the engine',
    open: 'Play it out with the engine',
    level: 'Opponent strength',
    levels: { easy: 'Easy opponent', medium: 'Medium opponent', hard: 'Strong opponent', max: 'Full strength' },
    thinking: 'The opponent is thinking…',
    won: 'Checkmate. You won!',
    lost: 'Checkmate. You lost.',
    you: 'You',
    undo: 'Take back',
    review: 'Review this game',
  },
  board: { promote: 'Promote the pawn to', white: 'White at the bottom', black: 'Black at the bottom' },
  piece: (code) => cap(NAME[code]),
  footer: 'Everything is computed in your browser. Engine: Stockfish.js 19 (GPLv3), pieces by Colin M.L. Burnett (GPLv2+), openings from Lichess (CC0).',
  sourceCode: 'Source code',
  account: {
    title: 'Account',
    signIn: 'Sign in',
    signUp: 'Sign up',
    doSignIn: 'Sign in',
    doSignUp: 'Create account',
    why: 'Your games and lines will be on all your devices',
    email: 'Email',
    password: 'Password',
    newPassword: 'New password',
    savePassword: 'Save password',
    minPassword: (n) => `At least ${n} characters`,
    forgot: 'Forgot your password?',
    resetTitle: 'Reset password',
    resetHint: 'We will send you a link to set a new password',
    doReset: 'Send link',
    back: 'Back to sign in',
    agree: 'By creating an account you agree to the',
    checkMail: 'Check your email',
    sentConfirm: (email) => `We sent an email to ${email}. Open the link in it to confirm your address. Any device will do.`,
    sentReset: (email) => `If ${email} has an account, a link to set a new password is on its way.`,
    spam: 'If the email is missing, check your spam folder',
    resend: 'Send again',
    resendIn: (s) => `Send again in ${s} s`,
    wait: 'One moment…',
    checking: 'Signing you in…',
    syncing: 'Saving your games…',
    synced: (n) => (n ? `All games saved: ${n}` : 'No games yet'),
    retry: 'Try again',
    change: 'Change password',
    signOut: 'Sign out',
    force: 'Sign out anyway',
    delete: 'Delete account',
    deleteWarning: 'Your account and all its games will be deleted for good, including from this browser.',
    deleteYes: 'Delete for good',
    cancel: 'Cancel',
    hint: 'Stored only in this browser.',
    local: 'Your games, usernames and training progress are stored only in this browser. With an account they will be on all your devices.',
    hintLink: 'Sign in to keep them',
    loadingGame: 'Loading the review…',
    gameFailed: 'This review could not be loaded. Check your connection or open the game from your list.',
    notices: {
      confirmed: 'Email confirmed, you are signed in',
      linkExpired: 'The link in the email no longer works. If your address is confirmed, just sign in. If not, request a new email.',
      sessionEnded: 'Your session ended. Sign in again to keep saving games to your account.',
      passwordChanged: 'Password changed',
      deleted: 'Account deleted',
    },
    problems: {
      network: 'Cannot reach the server. Check your connection and try again.',
      server: 'Something went wrong on the server. Try again a little later.',
      credentials: 'Wrong email or password',
      notConfirmed: 'This address is not confirmed yet: open the link in the email.',
      exists: 'There is already an account with this email.',
      weak: 'This password is too simple. Use at least 8 characters.',
      samePassword: 'This is your current password. Choose a different one.',
      badEmail: 'Check the email address',
      tooMany: 'Too many attempts. Wait a minute.',
      mailLimit: 'Emails are being sent too often. Try again later.',
      mailClosed: 'We cannot send email to this address yet',
      link: 'The link in the email no longer works. Request a new one.',
      session: 'Your session ended. Sign out and sign in again.',
      limit: 'Your account already has 500 games. Delete some to save new ones.',
      tooLarge: 'This game is too long for the account, it will stay in this browser',
      unsaved: 'Some of your data has not reached your account. If you sign out now, it will be lost.',
    },
  },
  privacy: {
    title: 'Privacy',
    link: 'privacy policy',
    updated: 'Updated December 29, 2026',
    contact: 'Questions? Ask on',
    sections: [
      { title: 'Without an account', text: 'Games, lines, usernames, training progress and settings are stored only in your browser. Analysis and screenshot recognition run on your device, and that data is not sent anywhere.' },
      { title: 'With an account', text: 'We store your email, a hash of your password, your email language, the usernames of your linked chess profiles, your reviewed games, your lines and your training progress. This is needed to sign you in and to have your games on all your devices. There are no ads or newsletters, and the data is not sold.' },
      { title: 'Who receives data', text: 'Accounts and games are stored by Supabase, emails are sent by Resend, and the site is hosted on GitHub Pages. These services may log IP addresses and request times. When you look up games by username, link a profile or view its stats, your browser contacts Chess.com or Lichess.' },
      { title: 'Cookies', text: 'The site does not use them. To keep you signed in, your session is kept in browser storage.' },
      { title: 'Deletion', text: 'You can delete your account at any time on the Profile page. Your email, usernames, games, lines and progress are deleted with it.' },
    ],
  },
  categories: {
    brilliant: 'Brilliant',
    great: 'Great move',
    best: 'Best move',
    excellent: 'Excellent',
    good: 'Good',
    tricky: 'Tricky',
    book: 'Theory',
    forced: 'Only move',
    inaccuracy: 'Inaccuracy',
    mistake: 'Mistake',
    miss: 'Missed chance',
    blunder: 'Blunder',
  },
  weaknesses: {
    hangs: 'Left hanging',
    fork: 'Opponent’s fork',
    tactics: 'Opponent’s tactic',
    mated: 'Allowed mate',
    missedMate: 'Missed mate',
    missedCapture: 'Piece not taken',
    missedTactics: 'Missed tactic',
    position: 'No material lost',
  },
  phases: { opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame' },
  problems: {
    noWhiteKing: 'There is no white king',
    noBlackKing: 'There is no black king',
    extraKing: 'Two kings of the same color',
    whitePawns: 'More than eight white pawns',
    blackPawns: 'More than eight black pawns',
    pawnRank: 'A pawn stands on the first or last rank',
    whitePieces: 'More than sixteen white pieces',
    blackPieces: 'More than sixteen black pieces',
    waitingInCheck: 'The side that just moved is in check. Check whose turn it is',
  },
  importError: (code, detail) => importErrors[code](detail),
  fact,
  opening: (name) => name,
}
