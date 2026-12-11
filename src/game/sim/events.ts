import type { CardColor } from './official';
import type { Player, Team } from './player';

export type RestartType = 'kickoff' | 'throwin' | 'corner' | 'goalkick' | 'freekick' | 'penalty';

/**
 * Something that happened in the match. The simulation only describes what
 * happened; sound, particles, banners and the commentators all listen to these
 * and decide for themselves how to react. That keeps the simulation free of
 * any audio or drawing code, so it runs headless in tests.
 */
export type MatchEvent =
  // Ball contact.
  | { type: 'kick'; x: number; y: number; speed: number; player: Player }
  | { type: 'bounce'; x: number; y: number; speed: number }
  | { type: 'deflect'; x: number; y: number; player: Player }
  | { type: 'post'; x: number; y: number; speed: number }
  | { type: 'challenge'; x: number; y: number; player: Player }
  /** A standing tackle that didn't get the ball. */
  | { type: 'whiff'; x: number; y: number; player: Player }
  | { type: 'tackle'; x: number; y: number; player: Player; other?: Player }
  | { type: 'save'; x: number; y: number; speed: number; player: Player; caught: boolean }
  // Play by play.
  | { type: 'possess'; x: number; y: number; player: Player; other?: Player }
  | { type: 'pass'; x: number; y: number; speed: number; player: Player; other: Player }
  | { type: 'through'; x: number; y: number; speed: number; player: Player; other: Player }
  | { type: 'lob'; x: number; y: number; speed: number; player: Player; other?: Player }
  | { type: 'shot'; x: number; y: number; speed: number; player: Player }
  | { type: 'header'; x: number; y: number; speed: number; player: Player }
  | { type: 'chance'; x: number; y: number; player: Player }
  | { type: 'miss'; x: number; y: number; height: number; team: Team }
  | { type: 'call'; x: number; y: number; player: Player }
  // Fouls: player fouled other. A card, if shown (second: a second yellow, so red), and whether it's a penalty.
  | { type: 'foul'; x: number; y: number; player: Player; other: Player; card?: CardColor; second: boolean; penalty: boolean }
  // Match flow.
  | { type: 'goal'; x: number; y: number; speed: number; team: Team; player?: Player }
  | { type: 'kickoff'; team: Team; reason: 'start' | 'second-half' | 'goal' }
  | { type: 'restart'; team: Team; restart: RestartType; x: number; y: number }
  | { type: 'retake'; team: Team; restart: RestartType; x: number; y: number }
  | { type: 'addedtime'; minutes: number }
  | { type: 'halftime' }
  | { type: 'fulltime' };

export type MatchEventType = MatchEvent['type'];
export type EventOf<T extends MatchEventType> = Extract<MatchEvent, { type: T }>;
export type MatchListener = (e: MatchEvent) => void;
