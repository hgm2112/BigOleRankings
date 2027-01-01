// Shared fetcher for the /social activity feed. Events are derived from
// existing rating timestamps — no activity table. Used by the server page
// (initial render) and /api/social/feed (Load more), so both stay in sync.

import { createClient, type SupabaseClient } from "@supabase/supabase-js"

export interface FeedUser {
  id: string
  username: string
  display_name: string | null
}

export interface FeedMedia {
  title: string
  media_type: string
  year: number | null
  poster_path: string | null
  tmdb_id: number
}

export interface FeedLiker {
  username: string
  display_name: string | null
}

export interface FeedEvent {
  key: string
  type: "gut" | "detailed" | "season" | "watch" | "full_series_rewatch" | "watchlist"
  at: string
  user: FeedUser
  media: FeedMedia
  /** The event owner's rating entry for this media, if one exists. */
  entryId: string | null
  /** The current viewer's rating entry for this media, if they have rated it. */
  viewerEntryId: string | null
  gut_rating?: number
  detailed_total?: number
  season_number?: number
  season_rating?: number
  dnf?: boolean
  watch_event_type?: "started" | "finished" | "stopped" | "dnf"
  rewatch_number?: number
  theater_visit_count?: number
  theater_ticket_path?: string | null
  theater_ticket_count?: number
  like_count: number
  liked_by_me: boolean
  likers: FeedLiker[]
}

export interface FeedPage {
  events: FeedEvent[]
  nextCursor: string | null
}

export const FEED_DEFAULT_LIMIT = 30
export const FEED_MAX_LIMIT = 30

interface ProfileRow {
  id: string
  username: string | null
  display_name: string | null
}

interface RatingEventRow {
  id: string
  user_id: string
  media_id: string
  gut_rating: number | null
  gut_rated_at: string | null
  detailed_enjoyment: number | null
  detailed_impact: number | null
  detailed_recommend: number | null
  detailed_watch_again: number | null
  detailed_rated_at: string | null
  theater_visit_count: number | null
  media: {
    title: string
    media_type: string
    year: number | null
    poster_path: string | null
    tmdb_id: number
  } | null
}

interface SeasonEventRow {
  user_id: string
  media_id: string
  season_number: number
  rating: number | null
  dnf: boolean
  updated_at: string
  media: {
    title: string
    media_type: string
    year: number | null
    poster_path: string | null
    tmdb_id: number
  } | null
}

interface WatchEventRow {
  id: string
  user_id: string
  media_id: string
  event_type: "started" | "finished" | "stopped" | "dnf"
  season_number: number | null
  occurred_at: string
  media: {
    title: string
    media_type: string
    year: number | null
    poster_path: string | null
    tmdb_id: number
  } | null
}

interface FullSeriesRewatchRow {
  id: string
  user_id: string
  media_id: string
  rewatch_number: number
  recognized_at: string
  media: {
    title: string
    media_type: string
    year: number | null
    poster_path: string | null
    tmdb_id: number
  } | null
}

interface WatchlistRow {
  id: string
  user_id: string
  media_id: string
  created_at: string
  media: {
    title: string
    media_type: string
    year: number | null
    poster_path: string | null
    tmdb_id: number
  } | null
}

interface LikeRow {
  event_key: string
  user_id: string
  liker: unknown
}

type DraftEvent = Omit<FeedEvent, "like_count" | "liked_by_me" | "likers"> & { mediaId: string }

const EVENT_SELECT = `id, user_id, media_id,
  gut_rating, gut_rated_at,
  detailed_enjoyment, detailed_impact, detailed_recommend, detailed_watch_again, detailed_rated_at,
  theater_visit_count,
  media:media_id (title, media_type, year, poster_path, tmdb_id)`

const SEASON_SELECT = `user_id, media_id, season_number, rating, dnf, updated_at,
  media:media_id (title, media_type, year, poster_path, tmdb_id)`

const WATCH_SELECT = `id, user_id, media_id, event_type, season_number, occurred_at,
  media:media_id (title, media_type, year, poster_path, tmdb_id)`

const FULL_SERIES_REWATCH_SELECT = `id, user_id, media_id, rewatch_number, recognized_at,
  media:media_id (title, media_type, year, poster_path, tmdb_id)`

const WATCHLIST_SELECT = `id, user_id, media_id, created_at,
  media:media_id (title, media_type, year, poster_path, tmdb_id)`

function normalizeMedia(raw: RatingEventRow["media"] | SeasonEventRow["media"]): FeedMedia | null {
  if (!raw?.title || !raw.media_type) return null
  return {
    title: raw.title,
    media_type: raw.media_type,
    year: raw.year ?? null,
    poster_path: raw.poster_path ?? null,
    tmdb_id: raw.tmdb_id ?? 0,
  }
}

function asMedia(raw: unknown): RatingEventRow["media"] {
  return Array.isArray(raw) ? (raw[0] as RatingEventRow["media"]) : (raw as RatingEventRow["media"])
}

async function attachLikes(
  supabase: SupabaseClient,
  viewerId: string,
  page: DraftEvent[]
): Promise<FeedEvent[]> {
  if (page.length === 0) return []

  const { data } = await supabase
    .from("feed_likes")
    .select("event_key, user_id, liker:user_id (username, display_name)")
    .in("event_key", page.map((e) => e.key))

  const byKey = new Map<string, { liked: boolean; likers: FeedLiker[] }>()
  for (const row of (data ?? []) as unknown as LikeRow[]) {
    let entry = byKey.get(row.event_key)
    if (!entry) {
      entry = { liked: false, likers: [] }
      byKey.set(row.event_key, entry)
    }
    if (row.user_id === viewerId) entry.liked = true
    const liker = Array.isArray(row.liker) ? row.liker[0] : row.liker
    if (liker?.username) {
      entry.likers.push({ username: liker.username, display_name: liker.display_name ?? null })
    }
  }

  return page.map((event) => {
    const likes = byKey.get(event.key) ?? { liked: false, likers: [] }
    const { mediaId: _mediaId, ...eventData } = event
    return {
      ...eventData,
      like_count: likes.likers.length,
      liked_by_me: likes.liked,
      likers: likes.likers,
    }
  })
}

export async function fetchSocialFeed(
  supabase: SupabaseClient,
  viewerId: string,
  opts: { limit?: number; before?: string | null } = {}
): Promise<FeedPage> {
  const limit = Math.min(Math.max(opts.limit ?? FEED_DEFAULT_LIMIT, 1), FEED_MAX_LIMIT)
  const before = opts.before ?? null

  const { data: followsData } = await supabase
    .from("follows")
    .select("following_id")
    .eq("follower_id", viewerId)

  const ids = [viewerId, ...(followsData ?? []).map((f) => f.following_id as string)]

  const { data: profilesData } = await supabase
    .from("profiles")
    .select("id, username, display_name")
    .in("id", ids)

  const profileById = new Map<string, FeedUser>()
  for (const p of (profilesData ?? []) as ProfileRow[]) {
    profileById.set(p.id, {
      id: p.id,
      username: p.username ?? "unknown",
      display_name: p.display_name ?? null,
    })
  }

  const gutQuery = supabase
    .from("ratings")
    .select(EVENT_SELECT)
    .in("user_id", ids)
    .not("gut_rated_at", "is", null)
    .order("gut_rated_at", { ascending: false })
    .limit(limit)

  const detailedQuery = supabase
    .from("ratings")
    .select(EVENT_SELECT)
    .in("user_id", ids)
    .not("detailed_rated_at", "is", null)
    .order("detailed_rated_at", { ascending: false })
    .limit(limit)

  const seasonQuery = supabase
    .from("season_ratings")
    .select(SEASON_SELECT)
    .in("user_id", ids)
    .or("rating.not.is.null,dnf.eq.true")
    .order("updated_at", { ascending: false })
    .limit(limit)

  const watchQuery = supabase
    .from("watch_activities")
    .select(WATCH_SELECT)
    .in("user_id", ids)
    .order("occurred_at", { ascending: false })
    .limit(limit)

  const fullSeriesQuery = supabase
    .from("tv_full_series_rewatches")
    .select(FULL_SERIES_REWATCH_SELECT)
    .in("user_id", ids)
    .order("recognized_at", { ascending: false })
    .limit(limit)

  if (before) {
    gutQuery.lt("gut_rated_at", before)
    detailedQuery.lt("detailed_rated_at", before)
    seasonQuery.lt("updated_at", before)
    watchQuery.lt("occurred_at", before)
    fullSeriesQuery.lt("recognized_at", before)
  }

  const [gutRes, detailedRes, seasonRes, watchRes, fullSeriesRes] = await Promise.all([
    gutQuery,
    detailedQuery,
    seasonQuery,
    watchQuery,
    fullSeriesQuery,
  ])

  // If migration isn't applied yet, treat full-series results as empty.
  const fullSeriesResult = fullSeriesRes as { data?: FullSeriesRewatchRow[] | null; error?: unknown }
  const safeFullSeriesRows = (fullSeriesResult.error ? [] : (fullSeriesResult.data ?? [])) as FullSeriesRewatchRow[]

  // Watchlist rows are private (owner-only RLS). To show "added to Watchlist"
  // in Recent Activity like ratings/watched, read them via service role scoped
  // to the feed audience (viewer + followed users). Derived from current rows,
  // so events disappear when items leave the watchlist.
  let watchlistRows: WatchlistRow[] = []
  const serviceUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (serviceUrl && serviceKey) {
    const service = createClient(serviceUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const watchlistQuery = service
      .from("watchlist")
      .select(WATCHLIST_SELECT)
      .in("user_id", ids)
      .order("created_at", { ascending: false })
      .limit(limit)
    if (before) watchlistQuery.lt("created_at", before)
    const { data: wlData } = await watchlistQuery
    watchlistRows = (wlData ?? []) as unknown as WatchlistRow[]
  }

  const events: DraftEvent[] = []

  for (const raw of ((gutRes.data ?? []) as unknown as RatingEventRow[])) {
    if (!raw.gut_rated_at || raw.gut_rating == null) continue
    const media = normalizeMedia(asMedia(raw.media))
    if (!media) continue
    const user = profileById.get(raw.user_id)
    if (!user) continue
    events.push({
      key: `gut:${raw.id}`,
      type: "gut",
      at: raw.gut_rated_at,
      user,
      media,
      mediaId: raw.media_id,
      entryId: raw.id,
      viewerEntryId: null,
      gut_rating: raw.gut_rating,
      theater_visit_count: media.media_type === "movie" ? (raw.theater_visit_count ?? 0) : 0,
    })
  }

  for (const raw of ((detailedRes.data ?? []) as unknown as RatingEventRow[])) {
    if (!raw.detailed_rated_at) continue
    if (
      raw.detailed_enjoyment == null ||
      raw.detailed_impact == null ||
      raw.detailed_recommend == null ||
      raw.detailed_watch_again == null
    )
      continue
    const media = normalizeMedia(asMedia(raw.media))
    if (!media) continue
    const user = profileById.get(raw.user_id)
    if (!user) continue
    events.push({
      key: `detailed:${raw.id}`,
      type: "detailed",
      at: raw.detailed_rated_at,
      user,
      media,
      mediaId: raw.media_id,
      entryId: raw.id,
      viewerEntryId: null,
      detailed_total:
        raw.detailed_enjoyment + raw.detailed_impact + raw.detailed_recommend + raw.detailed_watch_again,
      theater_visit_count: media.media_type === "movie" ? (raw.theater_visit_count ?? 0) : 0,
    })
  }

  const seasonRows = ((seasonRes.data ?? []) as unknown as SeasonEventRow[]).filter(
    (r) => r.rating != null || r.dnf
  )

  let entryIdByKey = new Map<string, string>()
  if (seasonRows.length > 0 || safeFullSeriesRows.length > 0 || watchlistRows.length > 0) {
    const mediaIds = [...new Set([...seasonRows.map((r) => r.media_id), ...safeFullSeriesRows.map((r) => r.media_id), ...watchlistRows.map((r) => r.media_id)])]
    const userIds = [...new Set([...seasonRows.map((r) => r.user_id), ...safeFullSeriesRows.map((r) => r.user_id), ...watchlistRows.map((r) => r.user_id)])]
    const { data: ratingLinks } = await supabase
      .from("ratings")
      .select("id, user_id, media_id")
      .in("user_id", userIds)
      .in("media_id", mediaIds)

    entryIdByKey = new Map(
      ((ratingLinks ?? []) as { id: string; user_id: string; media_id: string }[]).map((r) => [
        `${r.user_id}:${r.media_id}`,
        r.id,
      ])
    )
  }

  const watchRows = ((watchRes.data ?? []) as unknown as WatchEventRow[])
  const fullSeriesRows = safeFullSeriesRows

  const completionKeys = new Set(
    watchRows
      .filter((w) => (w.event_type === "finished" || w.event_type === "dnf") && w.season_number != null)
      .map((w) => `${w.user_id}:${w.media_id}:${w.season_number}`)
  )

  for (const raw of seasonRows) {
    const seasonKey = `${raw.user_id}:${raw.media_id}:${raw.season_number}`
    if (completionKeys.has(seasonKey)) continue
    const media = normalizeMedia(asMedia(raw.media))
    if (!media) continue
    const user = profileById.get(raw.user_id)
    if (!user) continue
    events.push({
      key: `season:${raw.user_id}:${raw.media_id}:${raw.season_number}`,
      type: "season",
      at: raw.updated_at,
      user,
      media,
      mediaId: raw.media_id,
      entryId: entryIdByKey.get(`${raw.user_id}:${raw.media_id}`) ?? null,
      viewerEntryId: null,
      season_number: raw.season_number,
      season_rating: raw.rating ?? undefined,
      dnf: raw.dnf,
    })
  }

  const watchSeasonRatingByKey = new Map<string, { rating: number | null; dnf: boolean }>()
  if (watchRows.length > 0) {
    const watchMediaIds = [...new Set(watchRows.map((r) => r.media_id))]
    const watchUserIds = [...new Set(watchRows.map((r) => r.user_id))]
    const missingPairs = watchUserIds.flatMap((uid) =>
      watchMediaIds
        .filter((mid) => !entryIdByKey.has(`${uid}:${mid}`))
        .map((mid) => ({ uid, mid }))
    )
    if (missingPairs.length > 0) {
      const { data: ratingLinks } = await supabase
        .from("ratings")
        .select("id, user_id, media_id")
        .in("user_id", [...new Set(missingPairs.map((p) => p.uid))])
        .in("media_id", [...new Set(missingPairs.map((p) => p.mid))])
      for (const r of (ratingLinks ?? []) as { id: string; user_id: string; media_id: string }[]) {
        entryIdByKey.set(`${r.user_id}:${r.media_id}`, r.id)
      }
    }

    const tvSeasonWatchRows = watchRows.filter((w) => w.season_number != null)
    if (tvSeasonWatchRows.length > 0) {
      const srUserIds = [...new Set(tvSeasonWatchRows.map((w) => w.user_id))]
      const srMediaIds = [...new Set(tvSeasonWatchRows.map((w) => w.media_id))]
      const { data: srRows } = await supabase
        .from("season_ratings")
        .select("user_id, media_id, season_number, rating, dnf")
        .in("user_id", srUserIds)
        .in("media_id", srMediaIds)
      for (const sr of (srRows ?? []) as { user_id: string; media_id: string; season_number: number; rating: number | null; dnf: boolean }[]) {
        watchSeasonRatingByKey.set(`${sr.user_id}:${sr.media_id}:${sr.season_number}`, { rating: sr.rating, dnf: sr.dnf })
      }
    }
  }

  for (const raw of watchRows) {
    const media = normalizeMedia(asMedia(raw.media))
    if (!media) continue
    const user = profileById.get(raw.user_id)
    if (!user) continue
    const seasonKey = raw.season_number != null ? `${raw.user_id}:${raw.media_id}:${raw.season_number}` : null
    const sr = seasonKey ? watchSeasonRatingByKey.get(seasonKey) : undefined
    events.push({
      key: `watch:${raw.id}`,
      type: "watch",
      at: raw.occurred_at,
      user,
      media,
      mediaId: raw.media_id,
      entryId: entryIdByKey.get(`${raw.user_id}:${raw.media_id}`) ?? null,
      viewerEntryId: null,
      season_number: raw.season_number ?? undefined,
      season_rating: sr?.rating ?? undefined,
      watch_event_type: raw.event_type,
      dnf: raw.event_type === "dnf" || sr?.dnf === true,
    })
  }

  for (const raw of fullSeriesRows) {
    const media = normalizeMedia(asMedia(raw.media))
    if (!media) continue
    const user = profileById.get(raw.user_id)
    if (!user) continue
    events.push({
      key: `full_series_rewatch:${raw.id}`,
      type: "full_series_rewatch",
      at: raw.recognized_at,
      user,
      media,
      mediaId: raw.media_id,
      entryId: entryIdByKey.get(`${raw.user_id}:${raw.media_id}`) ?? null,
      viewerEntryId: null,
      rewatch_number: raw.rewatch_number,
    })
  }

  for (const raw of watchlistRows) {
    const media = normalizeMedia(asMedia(raw.media))
    if (!media) continue
    const user = profileById.get(raw.user_id)
    if (!user) continue
    events.push({
      key: `watchlist:${raw.id}`,
      type: "watchlist",
      at: raw.created_at,
      user,
      media,
      mediaId: raw.media_id,
      entryId: entryIdByKey.get(`${raw.user_id}:${raw.media_id}`) ?? null,
      viewerEntryId: null,
    })
  }

  const allMediaIds = [...new Set(events.map((e) => e.mediaId))]
  if (allMediaIds.length > 0) {
    const { data: viewerRatings } = await supabase
      .from("ratings")
      .select("id, media_id")
      .eq("user_id", viewerId)
      .in("media_id", allMediaIds)

    const viewerEntryIdByMediaId = new Map<string, string>(
      ((viewerRatings ?? []) as { id: string; media_id: string }[]).map((r) => [r.media_id, r.id])
    )

    for (const event of events) {
      event.viewerEntryId = viewerEntryIdByMediaId.get(event.mediaId) ?? null
    }
  }

  const theaterEvents = events.filter(
    (e) => (e.type === "gut" || e.type === "detailed") && (e.theater_visit_count ?? 0) > 0 && e.media.media_type === "movie"
  )
  if (theaterEvents.length > 0) {
    const userIds = [...new Set(theaterEvents.map((e) => e.user.id))]
    const mediaIds = [...new Set(theaterEvents.map((e) => e.mediaId))]
    const { data: ticketRows } = await supabase
      .from("rating_theater_tickets")
      .select("user_id, media_id, image_path, slot")
      .in("user_id", userIds)
      .in("media_id", mediaIds)
      .order("slot", { ascending: true })

    const firstByPair = new Map<string, string>()
    const countByPair = new Map<string, number>()
    for (const t of (ticketRows ?? []) as { user_id: string; media_id: string; image_path: string; slot: number }[]) {
      const k = `${t.user_id}::${t.media_id}`
      countByPair.set(k, (countByPair.get(k) ?? 0) + 1)
      if (!firstByPair.has(k)) firstByPair.set(k, t.image_path)
    }
    for (const e of theaterEvents) {
      const k = `${e.user.id}::${e.mediaId}`
      e.theater_ticket_path = firstByPair.get(k) ?? null
      e.theater_ticket_count = countByPair.get(k) ?? 0
    }
  }

  events.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
  const page = await attachLikes(supabase, viewerId, events.slice(0, limit))
  // Each source query is capped at `limit`, so a full page may hide older
  // items; hand back a cursor and let the next fetch return empty when done.
  const nextCursor = events.length >= limit ? (page[page.length - 1]?.at ?? null) : null

  return { events: page, nextCursor }
}
