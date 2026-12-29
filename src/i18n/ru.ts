import type { Fact } from '../chess/explain.ts'
import type { ImportProblem } from '../chess/pgn.ts'
import type { Problem } from '../chess/position.ts'
import { formatScore } from '../chess/score.ts'
import type { Category, Phase } from '../chess/types.ts'
import type { Weakness } from '../chess/weakness.ts'
import { translateOpening } from './openings-ru.ts'

const ACC: Record<string, string> = { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя', k: 'короля' }
const NOM: Record<string, string> = { p: 'Пешка', n: 'Конь', b: 'Слон', r: 'Ладья', q: 'Ферзь', k: 'Король' }
const GEN: Record<string, string> = { p: 'пешки', n: 'коня', b: 'слона', r: 'ладьи', q: 'ферзя', k: 'короля' }

function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10
  const h = n % 100
  if (d === 1 && h !== 11) return one
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few
  return many
}

const mateIn = (n: number) => `мат в ${n} ${plural(n, 'ход', 'хода', 'ходов')}`

function gained(gain: number): string {
  if (gain >= 8) return 'ферзя'
  if (gain >= 5) return 'ладью'
  if (gain >= 3) return 'фигуру'
  return gain === 2 ? 'две пешки или качество' : 'пешку'
}

const categories: Record<Category, string> = {
  brilliant: 'Блестящий ход',
  great: 'Сильный ход',
  best: 'Лучший ход',
  excellent: 'Отличный ход',
  good: 'Хороший ход',
  tricky: 'Хитрый ход',
  book: 'Теория',
  forced: 'Единственный ход',
  inaccuracy: 'Неточность',
  mistake: 'Ошибка',
  miss: 'Упущенный шанс',
  blunder: 'Зевок',
}

const weaknesses: Record<Weakness, string> = {
  hangs: 'Оставлено под боем',
  fork: 'Вилка соперника',
  tactics: 'Комбинация соперника',
  mated: 'Мат от соперника',
  missedMate: 'Не замечен свой мат',
  missedCapture: 'Не взята фигура',
  missedTactics: 'Не замечена своя комбинация',
  position: 'Без потери материала',
}

const phases: Record<Phase, string> = { opening: 'Дебют', middlegame: 'Миттельшпиль', endgame: 'Эндшпиль' }

const importErrors: Record<ImportProblem, (detail: string) => string> = {
  badMove: (move) => `Ход «${move}» невозможен в этой позиции. Проверьте запись партии.`,
  badPgn: () => 'Не получилось прочитать PGN. Нужны ходы вида «1. e4 e5 2. Nf3 Nc6».',
  variant: (name) => `Вариант «${name}» не поддерживается, только классические шахматы.`,
  noMoves: () => 'В этой записи нет ходов.',
  notFound: (name) => `Игрок ${name} не найден. Проверьте ник.`,
  noGames: () => 'У этого игрока нет партий в классические шахматы.',
  tooMany: () => 'Сайт просит подождать: слишком много запросов. Попробуйте через минуту.',
  network: (site) => `${site} не отвечает. Проверьте интернет и попробуйте ещё раз.`,
  chesscomLink: () =>
    'Chess.com не отдаёт партии по ссылке. Найдите партию по нику или скопируйте её PGN через «Поделиться».',
  badImage: () => 'Не получилось открыть картинку. Подойдут PNG, JPG и WebP.',
}

const problems: Record<Problem, string> = {
  noWhiteKing: 'Нет белого короля',
  noBlackKing: 'Нет чёрного короля',
  extraKing: 'Два короля одного цвета',
  whitePawns: 'Больше восьми белых пешек',
  blackPawns: 'Больше восьми чёрных пешек',
  pawnRank: 'Пешка стоит на первой или последней горизонтали',
  whitePieces: 'Больше шестнадцати белых фигур',
  blackPieces: 'Больше шестнадцати чёрных фигур',
  waitingInCheck: 'Под шахом сторона, которая только что ходила. Проверьте, чей сейчас ход',
}

function fact(f: Fact): string {
  switch (f.k) {
    case 'checkmate':
      return 'Мат. Партия окончена.'
    case 'sacrifice': {
      const what = `Жертва ${GEN[f.piece]} на ${f.square}`
      if (f.mate) return `${what} ведёт к форсированному мату: ${mateIn(f.mate)}.`
      return f.winning ? `${what} работает, позиция выигрышная.` : `${what} работает, игра остаётся в равновесии.`
    }
    case 'only':
      return f.second
        ? `Только этот ход держит оценку ${formatScore(f.score)}. Следующий по силе, ${f.second.san}, даёт ${formatScore(f.second.score)}.`
        : 'Только этот ход держит оценку.'
    case 'trick': {
      const { trick, reply } = f
      const what = trick.k === 'sacrifice' ? `Жертва ${GEN[trick.piece]} на ${trick.square} не самая сильная, но соперник может запутаться.`
        : trick.k === 'mateThreat' ? `Ход грозит матом: ${trick.san}.`
        : trick.k === 'attack' ? `Ход создаёт угрозу: ${NOM[trick.piece].toLowerCase()} на ${trick.square} под боем.`
        : `Нападение сразу на ${ACC[trick.a]} и ${trick.a === trick.b ? 'ещё одну такую же фигуру' : ACC[trick.b]}.`
      return reply ? `${what} ${trick.k === 'sacrifice' ? 'Верный ответ' : 'Хороший ответ только один'}: ${reply}.` : what
    }
    case 'top':
      return 'Движок сыграл бы так же.'
    case 'near':
      return `Почти не уступает ${f.san}, первому выбору движка.`
    case 'fine':
      return `Нормальный ход, но ${f.san} чуть точнее.`
    case 'theory':
      return 'Ход из дебютной теории.'
    case 'forced':
      return 'Других возможных ходов нет.'
    case 'swing':
      return `Оценка была ${formatScore(f.from)}, стала ${formatScore(f.to)}.`
    case 'getsMated':
      return f.n === 1
        ? `Соперник ставит мат следующим ходом: ${f.san}.`
        : `Соперник получает ${mateIn(f.n)}, начиная с ${f.san}.`
    case 'hangs':
      return `${NOM[f.piece]} на ${f.square} без защиты, соперник забирает ${f.piece === 'p' || f.piece === 'r' ? 'её' : 'его'} ходом ${f.san}.`
    case 'losesAt':
      return `После ${f.san} соперник выигрывает материал на ${f.square}.`
    case 'fork':
      return `${f.san} нападает сразу на ${ACC[f.a]} и ${f.a === f.b ? `ещё одну такую же фигуру` : ACC[f.b]}.`
    case 'losesMaterial':
      return `После ${f.san} соперник за несколько ходов выигрывает ${gained(f.gain)}.`
    case 'missedMate':
      return f.n === 1 ? `Был мат в один ход: ${f.san}.` : `Был ${mateIn(f.n)}, начиная с ${f.san}.`
    case 'missedCapture':
      return `Сильнее ${f.san}, этот ход выигрывает ${ACC[f.piece]}.`
    case 'missedFork':
      return f.a === f.b ? `Сильнее ${f.san} с двойным ударом.` : `Сильнее ${f.san} с ударом сразу на ${ACC[f.a]} и ${ACC[f.b]}.`
    case 'missedMaterial':
      return `Сильнее ${f.san}, дальше ход выигрывает ${gained(f.gain)}.`
    case 'stronger':
      return `Сильнее ${f.san}.`
  }
}

export const ru = {
  locale: 'ru',
  title: 'Blunderlab: бесплатный разбор шахматных партий',
  nav: { new: 'Новый разбор', language: 'Язык', toLight: 'Светлая тема', toDark: 'Тёмная тема', profile: 'Профиль' },
  home: {
    title: 'Разобрать партию',
    saved: 'Мои партии',
    remove: 'Удалить разбор',
    unfinished: 'не закончен',
    search: 'Поиск по нику',
    notFound: (name: string) => `Партий с игроком «${name}» нет`,
    empty: 'Здесь появятся ваши разборы. По нику соперника можно найти любую свою партию с сайта.',
    found: (n: number) => `${plural(n, 'Найдена', 'Найдены', 'Найдено')} ${n} ${plural(n, 'партия', 'партии', 'партий')}`,
    meetings: (name: string, score: string) => `Встречи с ${name}: ${score}`,
    searched: (n: number, total: number) => `Поиск идёт по последним ${n.toLocaleString('ru')}${total > n ? ` из ${total.toLocaleString('ru')} ${plural(total, 'партии', 'партий', 'партий')}` : ` ${plural(n, 'партии', 'партиям', 'партиям')}`}`,
    linkHint: 'Чтобы искать по всем своим партиям с Chess.com и Lichess,',
    linkHintLink: 'привяжите ник',
  },
  profiles: {
    title: 'Игровые профили',
    why: 'По нику сайт узнаёт ваши партии: считает по ним статистику и поворачивает доску к вам.',
    link: 'Привязать',
    checking: 'Проверяю…',
    unlink: 'Отвязать',
  },
  stats: {
    results: 'Результаты',
    recent: (n: number, total: number) => `последние ${n.toLocaleString('ru')} из ${total.toLocaleString('ru')} ${plural(total, 'партии', 'партий', 'партий')}`,
    loading: 'Загружаю партии…',
    more: 'Загрузить партии постарше',
    refresh: 'Обновить',
    delayed: 'Новые партии с Chess.com иногда опаздывают на полчаса и больше',
    since: (date: string) => `Партии до ${date} загружены не все`,
    speed: 'Контроль времени',
    anySpeed: 'Любой контроль',
    period: 'Период',
    periods: { all: 'За всё время', week: 'За неделю', month: 'За месяц', year: 'За год' },
    noneFiltered: 'Таких партий среди загруженных нет',
    noneFilteredReviewed: 'Среди выбранных партий нет разобранных',
    rating: 'Рейтинг',
    ratingPool: 'Чей рейтинг показать',
    ratingChange: (diff: number, n: number) => `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${Math.abs(diff)} за ${n.toLocaleString('ru')} ${plural(n, 'партию', 'партии', 'партий')}`,
    ratingChart: (from: number, to: number) => `График рейтинга: было ${from}, стало ${to}`,
    peak: (rating: number, date: string) => `Максимум ${rating}, ${date}`,
    empty: 'У этого игрока пока нет партий',
    points: 'очков',
    reviewed: (n: number) => `По ${n} ${plural(n, 'разобранной партии', 'разобранным партиям', 'разобранным партиям')}`,
    noneReviewed: 'Точность, ошибки и стадии партии считает движок. Разберите хотя бы одну свою партию, и они появятся здесь.',
    games: (n: number) => `${n.toLocaleString('ru')} ${plural(n, 'партия', 'партии', 'партий')}`,
    outcomes: {
      win: (n: number) => `${n} ${plural(n, 'победа', 'победы', 'побед')}`,
      draw: (n: number) => `${n} ${plural(n, 'ничья', 'ничьи', 'ничьих')}`,
      loss: (n: number) => `${n} ${plural(n, 'поражение', 'поражения', 'поражений')}`,
    },
    as: { w: 'Белыми', b: 'Чёрными' },
    chart: 'Точность по партиям',
    chartHint: (n: number) => `Точка — одна партия, линия — среднее за ${n} последних`,
    average: 'в среднем',
    weak: 'Из-за чего ошибки',
    errors: (n: number) => `${n} ${plural(n, 'ошибка', 'ошибки', 'ошибок')}`,
    example: (opponent: string, move: number) => `${opponent}, ход ${move}`,
    moves: 'Ходы',
    total: 'Всего',
    perGame: 'За партию',
    openings: 'Дебюты',
    gamesShort: 'Партии',
    score: 'Очки',
    partial: (n: number, all: number) => `Ходы и стадии посчитаны по ${n} из ${all} разобранных партий`,
  },
  source: {
    label: 'Откуда взять партию',
    site: 'Сайт',
    image: 'Скриншот доски',
    orDrop: 'или перетащите файл',
    late: (time: string) => `Партия, которая закончилась в ${time}, ещё не пришла с Chess.com. Иногда это занимает больше получаса.`,
    username: (site: string) => `Ник на ${site}`,
    show: 'Показать партии',
    loading: 'Загружаю…',
    more: 'Показать ещё',
    paste: 'PGN, FEN или ссылка на партию Lichess',
    placeholder: '1. e4 e5 2. Nf3 Nc6 3. Bb5 …',
    analyze: 'Разобрать',
    openFile: 'Открыть файл',
    several: (n: number) => `В файле ${n} ${plural(n, 'партия', 'партии', 'партий')}. Какую разобрать?`,
    setUp: 'Расставить фигуры вручную',
    recognizing: 'Распознаю позицию…',
    loadingModel: 'Загружаю нейросеть, это нужно один раз…',
    win: 'победа',
    loss: 'поражение',
    draw: 'ничья',
  },
  speed: { bullet: 'пуля', blitz: 'блиц', rapid: 'рапид', classical: 'классика', daily: 'по переписке' } as Record<string, string>,
  side: { w: 'Белые', b: 'Чёрные' },
  review: {
    progress: (done: number, total: number) => `Проверено позиций: ${done} из ${total}`,
    cancel: 'Остановить',
    failed: 'Движок не запустился. Обновите страницу или попробуйте другой браузер.',
    retry: 'Повторить',
    report: 'Отчёт',
    moves: 'Ходы',
    practice: 'Работа над ошибками',
    accuracy: 'Точность',
    fix: 'Разобрать ошибки',
    look: 'Смотреть ходы',
    deeper: 'Проверить глубже',
    byPhase: 'Точность по стадиям',
    opening: 'Дебют',
    bookUntil: (move: string) => `по теории до ${move}`,
    start: 'Начальная позиция',
    better: 'Лучше было',
    showLine: 'Показать на доске',
    engine: 'Движок',
    depth: (n: number) => `глубина ${n}`,
    thinking: 'считаю…',
    instead: (move: string) => `вместо ${move}`,
    removeLine: 'Удалить вариант',
    engineOff: 'Включите движок, чтобы проверить этот ход',
    meanwhile: 'Ходы можно смотреть и делать уже сейчас',
    back: 'Вернуться к партии',
    tryMove: 'Перетащите фигуру или нажмите на неё, чтобы проверить свой ход',
    copyPgn: 'Скопировать PGN',
    downloadPgn: 'Скачать PGN',
    downloadHint: 'С оценками, знаками и вашими вариантами',
    copied: 'Скопировано',
    chart: 'График оценки по ходам',
    time: 'Время на ход',
    seconds: (n: number) => (n < 60 ? `${n < 10 ? n.toFixed(1) : Math.round(n)} с` : `${Math.floor(n / 60)} мин ${Math.round(n % 60)} с`),
    showMoves: (label: string) => `Показать ходы: ${label}`,
    gameNotFound: 'Этот разбор не найден в браузере. Возможно, он был удалён.',
    goHome: 'Разобрать новую партию',
  },
  share: {
    copy: 'Скопировать ссылку',
    hint: 'По ней разбор откроется у кого угодно. Он весь лежит в самой ссылке, на сервер ничего не отправляется.',
    copied: 'Ссылка скопирована',
    broken: 'Ссылка на разбор испорчена. Возможно, она скопировалась не целиком.',
  },
  departure: {
    forgot: 'Вы отошли от варианта, который учили:',
    own: 'Вы первым вышли из теории:',
    opponent: 'Соперник первым вышел из теории:',
    expected: (moves: string[]) => `Здесь играют ${moves.join(', ')}.`,
    repeat: 'Повторить этот вариант',
    learn: 'Выучить этот вариант',
  },
  controls: {
    first: 'В начало',
    prev: 'Предыдущий ход',
    next: 'Следующий ход',
    last: 'В конец',
    flip: 'Перевернуть доску',
    soundOn: 'Включить звук',
    soundOff: 'Выключить звук',
    prevError: 'Предыдущая ошибка',
    nextError: 'Следующая ошибка',
  },
  practice: {
    task: (played: string) => `В партии было ${played}. Найдите ход сильнее.`,
    counter: (i: number, n: number) => `Позиция ${i} из ${n}`,
    checking: 'Проверяю ход…',
    right: (san: string) => `${san}: верно, это лучший ход`,
    close: (san: string, best: string) => `${san} тоже подходит. Движок предпочитает ${best}.`,
    wrong: (san: string) => `${san} не решает проблему. Попробуйте ещё раз.`,
    shown: (best: string) => `Лучший ход: ${best}`,
    hint: 'Подсказка',
    hinted: (piece: string) => `Ходит ${NOM[piece].toLowerCase()}`,
    show: 'Показать ход',
    next: 'Следующая позиция',
    again: 'Начать сначала',
    none: 'Ошибок у этой стороны нет',
    done: (solved: number, n: number) => `Готово. Решено без подсказки: ${solved} из ${n}.`,
  },
  batch: {
    title: 'Разбор последних партий',
    waiting: (n: number) => `не ${plural(n, 'разобрана', 'разобраны', 'разобрано')} ${n.toLocaleString('ru')}`,
    why: 'Чем больше партий разобрано, тем точнее статистика ниже и тем больше задач из ваших ошибок.',
    count: 'Сколько партий',
    last: (n: number) => `До ${n} партий`,
    strength: 'Глубина разбора',
    normal: 'Обычный',
    fast: 'Быстрый',
    fastHint: 'В несколько раз быстрее, но оценки менее точные',
    start: (n: number) => `Разобрать ${n} ${plural(n, 'партию', 'партии', 'партий')}`,
    progress: (done: number, total: number) => `Разобрано ${done} из ${total}`,
    pause: 'Пауза',
    resume: 'Продолжить',
    background: 'Можно открывать другие страницы сайта, но не закрывайте вкладку. Готовые разборы уже сохранены.',
    done: (n: number) => `Готово, партий: ${n}.`,
    toPuzzles: 'Решать задачи из них',
    full: 'Место для разборов закончилось. Удалите ненужные партии на главной странице или войдите в аккаунт, там помещается 500.',
  },
  puzzles: {
    nav: 'Задачи',
    title: 'Задачи из ваших партий',
    how: 'Это позиции, где вы ошиблись. Найдите ход сильнее. Решённую задачу сайт предложит повторить завтра, а потом всё реже, нерешённая вернётся в следующий раз.',
    empty: 'Задачи берутся из разобранных партий. Привяжите ник и разберите несколько последних партий сразу.',
    toProfile: 'Перейти в профиль',
    today: (n: number) => `Сейчас: ${n} ${plural(n, 'задача', 'задачи', 'задач')}`,
    nothing: 'Сейчас решать нечего. Новые задачи появятся после разбора следующих партий.',
    start: 'Решать',
    byReason: 'По причинам ошибок',
    solved: (n: number, all: number) => `решено ${n} из ${all}`,
    train: 'Решать такие задачи',
    more: 'Решать дальше',
    back: 'Ко всем задачам',
    open: 'Открыть партию на этом ходу',
    failed: 'Не получилось загрузить партии с этими задачами. Проверьте интернет и попробуйте ещё раз.',
  },
  openings: {
    nav: 'Дебюты',
    title: 'Тренировка дебютов',
    how: 'Сначала сайт показывает новый вариант стрелками, потом вы играете его по памяти. Чтобы он не забылся, сайт предложит повторить его завтра, а потом всё реже.',
    local: 'Без аккаунта прогресс хранится только в этом браузере.',
    loading: 'Загружаю дебюты…',
    failed: 'Не получилось загрузить дебюты. Проверьте интернет и попробуйте ещё раз.',
    unknown: 'Вариантов для этого дебюта нет',
    search: 'Дебют или вариант',
    notFound: (query: string) => `Ничего не нашлось по запросу «${query}»`,
    yours: 'Вы играете',
    all: 'Все дебюты',
    linkHint: 'Чтобы увидеть здесь дебюты из своих партий,',
    as: { w: 'белыми', b: 'чёрными' },
    lines: (n: number) => `${n} ${plural(n, 'вариант', 'варианта', 'вариантов')}`,
    due: (n: number) => `Пора повторить ${n} ${plural(n, 'вариант', 'варианта', 'вариантов')}`,
    dueShort: (n: number) => `повторить ${n}`,
    review: 'Повторить',
    nothingDue: 'Сейчас повторять нечего',
    playAs: 'За кого играть',
    learned: (n: number, all: number) => `Выучено ${n} из ${all}`,
    count: (n: number, all: number) => `${n} из ${all}`,
    train: 'Начать тренировку',
    back: 'К списку вариантов',
    backToAll: 'Ко всем дебютам',
    left: (n: number) => `Осталось: ${n}`,
    follow: 'Повторите ход по стрелке',
    yourMove: 'Ваш ход',
    wrong: (san: string) => `${san} здесь не подходит. Попробуйте ещё раз.`,
    wrongShown: (san: string) => `${san} здесь не подходит, нужен ход по стрелке`,
    other: (san: string, name?: string) => (name ? `${san} ведёт в другой вариант: ${name}` : `${san} ведёт в другой вариант`),
    skip: 'Я знаю этот вариант',
    seen: 'Теперь сыграйте его по памяти',
    recall: 'Сыграть по памяти',
    clean: (when: string) => `Без ошибок. Повторить стоит ${when}.`,
    slipped: 'Сыграйте ещё раз, чтобы запомнить',
    again: 'Ещё раз',
    next: 'Следующий вариант',
    finish: 'Закончить',
    done: (clean: number, n: number) => `Готово. Без ошибок и подсказок: ${clean} из ${n}.`,
    analyze: 'Открыть в анализе',
    practice: 'Тренировать этот дебют',
  },
  editor: {
    title: 'Расстановка',
    fromImage: 'Проверьте позицию',
    hint: 'Перетащите фигуру на доску или выберите её и нажмите на клетку. Чтобы убрать фигуру, утащите её за край.',
    erase: 'Убрать фигуру',
    turn: 'Чей ход',
    bottom: 'Внизу',
    castling: 'Рокировка',
    enPassant: 'Взятие на проходе',
    noEnPassant: 'Нет',
    badFen: 'Это не FEN, доска не изменилась',
    analyze: 'Анализировать позицию',
    reset: 'Как на картинке',
    clear: 'Очистить',
    initial: 'Начальная позиция',
    original: 'Ваш скриншот',
    noGrid: 'Границы доски не нашлись, поэтому за доску принята вся картинка. Лучше обрезать скриншот по доске.',
    doubtful: (squares: string) => `Нейросеть не уверена в клетках: ${squares}. Они отмечены красным.`,
  },
  position: {
    title: 'Анализ позиции',
    edit: 'Изменить расстановку',
    copyFen: 'Скопировать FEN',
    downloadPgn: 'Скачать PGN',
    openLichess: 'Открыть на Lichess',
    openChesscom: 'Открыть на Chess.com',
    over: { checkmate: 'Мат', stalemate: 'Пат, ничья', draw: 'Ничья' },
    badFen: 'Эта позиция невозможна',
  },
  play: {
    title: 'Игра с движком',
    open: 'Доиграть с движком',
    level: 'Сила соперника',
    levels: { easy: 'Лёгкий соперник', medium: 'Средний соперник', hard: 'Сильный соперник', max: 'Полная сила' },
    thinking: 'Соперник думает…',
    won: 'Мат. Вы выиграли!',
    lost: 'Мат. Вы проиграли.',
    you: 'Вы',
    undo: 'Вернуть ход',
    review: 'Разобрать партию',
  },
  board: { promote: 'Во что превратить пешку', white: 'белые снизу', black: 'чёрные снизу' },
  piece: (code: string) => NOM[code],
  footer: 'Всё считается в вашем браузере. Движок Stockfish.js 19 (GPLv3), фигуры Colin M.L. Burnett (GPLv2+), дебюты Lichess (CC0).',
  sourceCode: 'Исходный код',
  account: {
    title: 'Аккаунт',
    signIn: 'Вход',
    signUp: 'Регистрация',
    doSignIn: 'Войти',
    doSignUp: 'Создать аккаунт',
    why: 'Партии и ваши варианты будут на всех устройствах',
    email: 'Почта',
    password: 'Пароль',
    newPassword: 'Новый пароль',
    savePassword: 'Сохранить пароль',
    minPassword: (n: number) => `Не короче ${n} символов`,
    forgot: 'Забыли пароль?',
    resetTitle: 'Восстановление пароля',
    resetHint: 'Пришлём ссылку, по которой можно задать новый пароль',
    doReset: 'Прислать ссылку',
    back: 'Вернуться ко входу',
    agree: 'Создавая аккаунт, вы соглашаетесь с',
    checkMail: 'Проверьте почту',
    sentConfirm: (email: string) => `Мы отправили письмо на ${email}. Откройте ссылку из него, чтобы подтвердить адрес. Это можно сделать на любом устройстве.`,
    sentReset: (email: string) => `Если на ${email} есть аккаунт, туда придёт ссылка для нового пароля.`,
    spam: 'Если письма нет, загляните в «Спам»',
    resend: 'Отправить ещё раз',
    resendIn: (s: number) => `Отправить ещё раз через ${s} с`,
    wait: 'Подождите…',
    checking: 'Проверяю вход…',
    syncing: 'Сохраняю партии…',
    synced: (n: number) => (n ? `Все партии сохранены: ${n}` : 'Партий пока нет'),
    retry: 'Повторить',
    change: 'Сменить пароль',
    signOut: 'Выйти',
    force: 'Всё равно выйти',
    delete: 'Удалить аккаунт',
    deleteWarning: 'Аккаунт и все партии в нём удалятся навсегда, в том числе из этого браузера.',
    deleteYes: 'Удалить навсегда',
    cancel: 'Отмена',
    hint: 'Хранятся только в этом браузере.',
    local: 'Партии, ники и прогресс тренировок хранятся только в этом браузере. С аккаунтом они будут на всех устройствах.',
    hintLink: 'Войти и сохранить',
    loadingGame: 'Загружаю разбор…',
    gameFailed: 'Не получилось загрузить этот разбор. Проверьте интернет или откройте партию из списка.',
    notices: {
      confirmed: 'Почта подтверждена, вы вошли',
      linkExpired: 'Ссылка из письма уже не действует. Если адрес подтверждён, просто войдите. Если нет, запросите новое письмо.',
      sessionEnded: 'Вход истёк. Войдите снова, чтобы партии сохранялись в аккаунт.',
      passwordChanged: 'Пароль изменён',
      deleted: 'Аккаунт удалён',
    },
    problems: {
      network: 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.',
      server: 'Сервер не ответил как надо. Попробуйте чуть позже.',
      credentials: 'Почта или пароль не подходят',
      notConfirmed: 'Адрес ещё не подтверждён: откройте ссылку из письма.',
      exists: 'Аккаунт с этой почтой уже есть.',
      weak: 'Пароль слишком простой. Нужно не меньше 8 символов.',
      samePassword: 'Это ваш нынешний пароль. Придумайте другой.',
      badEmail: 'Проверьте адрес почты',
      tooMany: 'Слишком много попыток. Подождите минуту.',
      mailLimit: 'Письма отправляются слишком часто. Попробуйте позже.',
      mailClosed: 'На этот адрес мы пока не можем отправить письмо',
      link: 'Ссылка из письма уже не действует. Запросите новую.',
      session: 'Вход истёк. Выйдите и войдите снова.',
      limit: 'В аккаунте уже 500 партий. Удалите ненужные, чтобы сохранялись новые.',
      tooLarge: 'Партия слишком длинная для аккаунта, она останется в этом браузере',
      unsaved: 'Не всё дошло до аккаунта. Если выйти сейчас, это пропадёт.',
    },
  },
  privacy: {
    title: 'Конфиденциальность',
    link: 'политикой конфиденциальности',
    updated: 'Обновлено 29 декабря 2026 г.',
    contact: 'Вопросы можно задать на',
    sections: [
      { title: 'Без аккаунта', text: 'Партии, варианты, ники, прогресс тренировок и настройки хранятся только в вашем браузере. Анализ и распознавание скриншотов идут на вашем устройстве, эти данные никуда не отправляются.' },
      { title: 'С аккаунтом', text: 'Мы храним вашу почту, пароль в виде хеша, язык писем, ники привязанных игровых профилей, разобранные партии, ваши варианты и прогресс тренировок. Это нужно для входа и для того, чтобы партии были на всех устройствах. Рекламы и рассылок нет, данные никому не продаются.' },
      { title: 'Кому передаются данные', text: 'Аккаунты и партии хранит Supabase, письма отправляет Resend, сам сайт размещён на GitHub Pages. Эти сервисы могут записывать IP-адрес и время запроса. Когда вы ищете партии по нику, привязываете профиль или смотрите его статистику, браузер обращается к Chess.com или Lichess.' },
      { title: 'Файлы cookie', text: 'Сайт их не использует. Чтобы вы не входили каждый раз, вход запоминается в хранилище браузера.' },
      { title: 'Удаление', text: 'Аккаунт можно удалить в любой момент на странице «Профиль». Вместе с ним удаляются почта, ники, партии, варианты и прогресс.' },
    ],
  },
  categories,
  weaknesses,
  phases,
  problems,
  importError: (code: ImportProblem, detail: string) => importErrors[code](detail),
  fact,
  opening: translateOpening,
}

export type Messages = typeof ru
