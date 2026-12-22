// Everything the game screen shows about the signed-in player, in one answer.
import { AVATARS } from './avatars.js';
import { GameError, avatarOf, displayName, listBets, lockPlayer, rewardContext, saveBadges } from './bets.js';
import { cleanName, listCompetitions } from './competitions.js';
import { listFavorites, listReminders } from './reminders.js';
import { dayOf } from './calendar.js';
import { questProgress } from './quests.js';
import { newBadges } from './rewards.js';
import { statsOf } from './badges.js';

export async function playerState(db, feeds, user, now, { key } = {}) {
  const { player, bets, notices } = await listBets(db, feeds, user, now, { key });
  const competitions = await listCompetitions(db, user, now);
  const { caught, earned, favorites: ids, extra } = await rewardContext(db, user);
  // Badges that no check-in would hand out: joined a crew, won a race, or earned before badges were kept here.
  const badges = newBadges(player, caught, extra, earned);
  if (badges.length) await saveBadges(db, user, badges, now);
  const row = (await db.query('SELECT * FROM players WHERE user_id = $1', [user.id])).rows[0];
  const today = dayOf(now);
  const ticket = (await db.query('SELECT points FROM rewards WHERE user_id = $1 AND key = $2', [user.id, `ticket:${today}`])).rows[0];
  return {
    player, bets, notices, competitions,
    profile: { name: displayName(row), nick: row.nick, avatar: avatarOf(row), prefs: row.prefs || {} },
    quests: questProgress(today, caught, { favorites: ids }), ticket: ticket?.points ?? null,
    stats: statsOf(player, caught, extra), earned: [...earned, ...badges], newBadges: badges,
    favorites: await listFavorites(db, user), reminders: await listReminders(db, user),
    doubleUsed: (await db.query("SELECT placed FROM bets WHERE user_id = $1 AND double AND status <> 'void' AND placed > $2", [user.id, now - 2 * 86400]))
      .rows.some(b => dayOf(Number(b.placed)) === today),
  };
}

const PREFS = ['rides', 'nudges', 'rivals'];
export async function saveProfile(db, user, { nick, avatar, prefs }) {
  if (nick !== undefined) {
    nick = cleanName(nick, 20);
    if (nick && nick.length < 2) throw new GameError('Use at least 2 characters.');
  }
  if (avatar !== undefined && !AVATARS.includes(avatar)) throw new GameError('Pick one of the avatars.');
  const chosen = Object.fromEntries(PREFS.filter(k => typeof prefs?.[k] === 'boolean').map(k => [k, prefs[k]]));
  return db.tx(async t => {
    await lockPlayer(t, user);
    const row = (await t.query(
      `UPDATE players SET nick = CASE WHEN $2 THEN $3 ELSE nick END, avatar = COALESCE($4, avatar), prefs = prefs || $5::jsonb WHERE user_id = $1 RETURNING *`,
      [user.id, nick !== undefined, nick || null, avatar ?? null, JSON.stringify(chosen)])).rows[0];
    return { name: displayName(row), nick: row.nick, avatar: avatarOf(row), prefs: row.prefs };
  });
}
