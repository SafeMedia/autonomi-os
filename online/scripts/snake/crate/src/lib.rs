
use std::cell::RefCell;
use std::collections::VecDeque;

pub const DEFAULT_COLS: u8 = 28;
pub const DEFAULT_ROWS: u8 = 20;
const START_LENGTH: usize = 4;
const FOOD_POINTS: u32 = 10;
const BONUS_POINTS: u32 = 50;
const BONUS_EVERY: u32 = 5;
pub const BONUS_TICKS: u32 = 45;
const QUEUE: usize = 2;
const START_TICK_MS: [u32; 3] = [160, 120, 85];
const TICK_STEP_MS: u32 = 2;
const MIN_TICK_MS: u32 = 55;

pub const ATE: u32 = 1;
pub const ATE_BONUS: u32 = 2;
pub const DIED: u32 = 4;
pub const BONUS_APPEARED: u32 = 8;
pub const BONUS_EXPIRED: u32 = 16;
pub const WON: u32 = 32;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    Title = 0,
    Running = 1,
    Over = 2,
    Won = 3,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Dir {
    Up = 0,
    Right = 1,
    Down = 2,
    Left = 3,
}

impl Dir {
    fn from(value: u32) -> Option<Dir> {
        match value {
            0 => Some(Dir::Up),
            1 => Some(Dir::Right),
            2 => Some(Dir::Down),
            3 => Some(Dir::Left),
            _ => None,
        }
    }

    fn opposite(self) -> Dir {
        match self {
            Dir::Up => Dir::Down,
            Dir::Right => Dir::Left,
            Dir::Down => Dir::Up,
            Dir::Left => Dir::Right,
        }
    }

    fn delta(self) -> (i16, i16) {
        match self {
            Dir::Up => (0, -1),
            Dir::Right => (1, 0),
            Dir::Down => (0, 1),
            Dir::Left => (-1, 0),
        }
    }
}

pub type Cell = (u8, u8);

pub struct Game {
    pub cols: u8,
    pub rows: u8,
    pub phase: Phase,
    pub difficulty: u32,
    pub body: VecDeque<Cell>,
    pub dir: Dir,
    queue: VecDeque<Dir>,
    pub food: Cell,
    pub bonus: Option<Cell>,
    pub bonus_ticks: u32,
    pub score: u32,
    pub eaten: u32,
    pub tick_ms: u32,
    seed: u32,
    cells: Vec<u8>,
}

impl Game {
    pub fn new(seed: u32, cols: u8, rows: u8) -> Game {
        Game {
            cols: cols.max(8),
            rows: rows.max(8),
            phase: Phase::Title,
            difficulty: 1,
            body: VecDeque::new(),
            dir: Dir::Right,
            queue: VecDeque::new(),
            food: (0, 0),
            bonus: None,
            bonus_ticks: 0,
            score: 0,
            eaten: 0,
            tick_ms: START_TICK_MS[1],
            seed: if seed == 0 { 0x9e37_79b9 } else { seed },
            cells: Vec::new(),
        }
    }

    fn random(&mut self) -> u32 {
        let mut x = self.seed;

        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.seed = x;
        x
    }

    fn occupied(&self, cell: Cell) -> bool {
        self.body.contains(&cell) || cell == self.food || self.bonus == Some(cell)
    }

    fn free_cell(&mut self) -> Option<Cell> {
        let total = self.cols as u32 * self.rows as u32;
        let taken = self.body.len() as u32 + 1 + u32::from(self.bonus.is_some());

        if taken >= total {
            let free: Vec<Cell> = (0..self.rows)
                .flat_map(|y| (0..self.cols).map(move |x| (x, y)))
                .filter(|&cell| !self.occupied(cell))
                .collect();

            return if free.is_empty() {
                None
            } else {
                Some(free[(self.random() as usize) % free.len()])
            };
        }

        loop {
            let at = self.random() % total;
            let cell = ((at % self.cols as u32) as u8, (at / self.cols as u32) as u8);

            if !self.occupied(cell) {
                return Some(cell);
            }
        }
    }

    pub fn start(&mut self, difficulty: u32) {
        let (cx, cy) = (self.cols / 2, self.rows / 2);

        self.difficulty = difficulty.min(2);
        self.body = (0..START_LENGTH as u8).map(|i| (cx - i, cy)).collect();
        self.dir = Dir::Right;
        self.queue.clear();
        self.bonus = None;
        self.bonus_ticks = 0;
        self.score = 0;
        self.eaten = 0;
        self.tick_ms = START_TICK_MS[self.difficulty as usize];
        self.food = (u8::MAX, u8::MAX);
        self.food = self.free_cell().unwrap_or((0, 0));
        self.phase = Phase::Running;
    }

    pub fn turn(&mut self, dir: Dir) -> bool {
        if self.phase != Phase::Running || self.queue.len() >= QUEUE {
            return false;
        }

        let last = *self.queue.back().unwrap_or(&self.dir);

        if dir == last || dir == last.opposite() {
            return false;
        }
        self.queue.push_back(dir);
        true
    }

    pub fn step(&mut self) -> u32 {
        if self.phase != Phase::Running {
            return 0;
        }

        let mut events = 0;

        if let Some(dir) = self.queue.pop_front() {
            self.dir = dir;
        }

        let (hx, hy) = self.body[0];
        let (dx, dy) = self.dir.delta();
        let (nx, ny) = (hx as i16 + dx, hy as i16 + dy);

        if nx < 0 || ny < 0 || nx >= self.cols as i16 || ny >= self.rows as i16 {
            self.phase = Phase::Over;
            return events | DIED;
        }

        let next = (nx as u8, ny as u8);
        let grows = next == self.food;
        let hits_body = self
            .body
            .iter()
            .take(self.body.len() - usize::from(!grows))
            .any(|&cell| cell == next);

        if hits_body {
            self.phase = Phase::Over;
            return events | DIED;
        }

        self.body.push_front(next);

        if self.bonus == Some(next) {
            events |= ATE_BONUS;
            self.score += BONUS_POINTS;
            self.bonus = None;
            self.bonus_ticks = 0;
        } else if self.bonus.is_some() {
            self.bonus_ticks -= 1;
            if self.bonus_ticks == 0 {
                self.bonus = None;
                events |= BONUS_EXPIRED;
            }
        }

        if grows {
            events |= ATE;
            self.score += FOOD_POINTS;
            self.eaten += 1;
            self.tick_ms = self
                .tick_ms
                .saturating_sub(TICK_STEP_MS)
                .max(MIN_TICK_MS);
            match self.free_cell() {
                Some(cell) => self.food = cell,
                None => {
                    self.phase = Phase::Won;
                    return events | WON;
                }
            }
            if self.eaten % BONUS_EVERY == 0 && self.bonus.is_none() {
                if let Some(cell) = self.free_cell() {
                    self.bonus = Some(cell);
                    self.bonus_ticks = BONUS_TICKS;
                    events |= BONUS_APPEARED;
                }
            }
        } else {
            self.body.pop_back();
        }

        events
    }

    fn cells(&mut self) -> &[u8] {
        self.cells.clear();
        for &(x, y) in &self.body {
            self.cells.push(x);
            self.cells.push(y);
        }
        &self.cells
    }
}

struct Shared(RefCell<Option<Game>>);

unsafe impl Sync for Shared {}

static GAME: Shared = Shared(RefCell::new(None));

fn with<T>(f: impl FnOnce(&mut Game) -> T, otherwise: T) -> T {
    match GAME.0.borrow_mut().as_mut() {
        Some(game) => f(game),
        None => otherwise,
    }
}

#[no_mangle]
pub extern "C" fn snake_init(seed: u32, cols: u32, rows: u32) {
    let cols = if cols == 0 { DEFAULT_COLS } else { cols.min(64) as u8 };
    let rows = if rows == 0 { DEFAULT_ROWS } else { rows.min(64) as u8 };

    *GAME.0.borrow_mut() = Some(Game::new(seed, cols, rows));
}

#[no_mangle]
pub extern "C" fn snake_start(difficulty: u32) {
    with(|game| game.start(difficulty), ());
}

#[no_mangle]
pub extern "C" fn snake_turn(dir: u32) -> u32 {
    with(|game| Dir::from(dir).map_or(false, |dir| game.turn(dir)) as u32, 0)
}

#[no_mangle]
pub extern "C" fn snake_step() -> u32 {
    with(|game| game.step(), 0)
}

#[no_mangle]
pub extern "C" fn snake_phase() -> u32 {
    with(|game| game.phase as u32, 0)
}

#[no_mangle]
pub extern "C" fn snake_score() -> u32 {
    with(|game| game.score, 0)
}

#[no_mangle]
pub extern "C" fn snake_eaten() -> u32 {
    with(|game| game.eaten, 0)
}

#[no_mangle]
pub extern "C" fn snake_length() -> u32 {
    with(|game| game.body.len() as u32, 0)
}

#[no_mangle]
pub extern "C" fn snake_body_ptr() -> *const u8 {
    with(|game| game.cells().as_ptr(), std::ptr::null())
}

#[no_mangle]
pub extern "C" fn snake_dir() -> u32 {
    with(|game| game.dir as u32, 1)
}

#[no_mangle]
pub extern "C" fn snake_food() -> u32 {
    with(|game| (game.food.0 as u32) << 8 | game.food.1 as u32, 0)
}

#[no_mangle]
pub extern "C" fn snake_bonus() -> u32 {
    with(
        |game| game.bonus.map_or(0xffff, |(x, y)| (x as u32) << 8 | y as u32),
        0xffff,
    )
}

#[no_mangle]
pub extern "C" fn snake_bonus_ticks() -> u32 {
    with(|game| game.bonus_ticks, 0)
}

#[no_mangle]
pub extern "C" fn snake_tick_ms() -> u32 {
    with(|game| game.tick_ms, START_TICK_MS[1])
}

#[no_mangle]
pub extern "C" fn snake_cols() -> u32 {
    with(|game| game.cols as u32, DEFAULT_COLS as u32)
}

#[no_mangle]
pub extern "C" fn snake_rows() -> u32 {
    with(|game| game.rows as u32, DEFAULT_ROWS as u32)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn running(seed: u32) -> Game {
        let mut game = Game::new(seed, DEFAULT_COLS, DEFAULT_ROWS);

        game.start(1);
        game
    }

    #[test]
    fn starts_four_long_in_the_middle_heading_right() {
        let game = running(1);

        assert_eq!(game.body.len(), 4);
        assert_eq!(game.body[0], (14, 10));
        assert_eq!(game.dir, Dir::Right);
        assert!(!game.body.contains(&game.food));
    }

    #[test]
    fn refuses_a_turn_straight_back_and_keeps_two() {
        let mut game = running(1);

        assert!(!game.turn(Dir::Left));
        assert!(!game.turn(Dir::Right));
        assert!(game.turn(Dir::Up));
        assert!(game.turn(Dir::Left));
        assert!(!game.turn(Dir::Down));
        game.food = (0, 0);
        game.step();
        game.step();
        assert_eq!(game.body[0], (13, 9));
    }

    #[test]
    fn grows_scores_and_speeds_up_when_it_eats() {
        let mut game = running(1);

        game.food = (15, 10);
        assert_eq!(game.step() & ATE, ATE);
        assert_eq!(game.body.len(), 5);
        assert_eq!(game.score, 10);
        assert_eq!(game.tick_ms, 118);
        assert!(!game.body.contains(&game.food));
    }

    #[test]
    fn dies_at_the_wall() {
        let mut game = running(1);

        game.food = (0, 0);
        let mut events = 0;

        for _ in 0..14 {
            events = game.step();
        }
        assert_eq!(events & DIED, DIED);
        assert_eq!(game.phase, Phase::Over);
    }

    #[test]
    fn dies_on_its_body_but_may_follow_its_tail() {
        let mut game = running(1);

        game.food = (0, 0);
        game.turn(Dir::Up);
        game.step();
        game.turn(Dir::Left);
        game.step();
        game.turn(Dir::Down);
        game.step();
        assert_eq!(game.step(), 0);
        assert_eq!(game.phase, Phase::Running);

        let mut game = running(1);

        game.body = [(5, 5), (6, 5), (6, 6), (5, 6), (4, 6)].into_iter().collect();
        game.dir = Dir::Down;
        game.food = (0, 0);
        assert_eq!(game.step() & DIED, DIED);
    }

    #[test]
    fn brings_a_bonus_every_fifth_food_that_goes_after_a_while() {
        let mut game = running(7);
        let mut appeared = false;

        for _ in 0..5 {
            let (hx, hy) = game.body[0];

            game.food = (hx + 1, hy);
            appeared = game.step() & BONUS_APPEARED != 0;
            game.dir = Dir::Right;
            if game.body[0].0 > 24 {
                break;
            }
        }
        assert!(appeared);
        assert_eq!(game.bonus_ticks, BONUS_TICKS);

        let mut game = running(7);

        game.bonus = Some((0, 0));
        game.bonus_ticks = 1;
        game.food = (0, 1);
        assert_eq!(game.step() & BONUS_EXPIRED, BONUS_EXPIRED);
        assert_eq!(game.bonus, None);
    }

    #[test]
    fn wins_when_the_board_is_full() {
        let mut game = Game::new(3, 8, 8);

        game.start(0);
        game.body = (0..8)
            .flat_map(|y| (0..8).map(move |x| (x, y)))
            .filter(|&cell| cell != (7, 7) && cell != (6, 7))
            .collect();
        game.body.retain(|&cell| cell != (5, 7));
        game.body.push_front((5, 7));
        game.food = (6, 7);
        game.dir = Dir::Right;
        game.queue.clear();
        game.step();
        game.food = (7, 7);
        assert_eq!(game.step() & WON, WON);
        assert_eq!(game.phase, Phase::Won);
    }

    #[test]
    fn is_the_same_run_for_the_same_seed() {
        let mut a = running(42);
        let mut b = running(42);

        assert_eq!(a.food, b.food);
        a.food = (15, 10);
        b.food = (15, 10);
        a.step();
        b.step();
        assert_eq!(a.food, b.food);
    }
}
