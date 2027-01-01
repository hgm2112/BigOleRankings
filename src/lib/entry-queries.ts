// Shared select + flatten helpers for the ratings -> media -> (movies|tv_shows) shape.
// Used by both server pages and client components so the rest of the app keeps
// consuming a flat "entry" object.

import type { SupabaseClient } from "@supabase/supabase-js"

export const ENTRY_SELECT = `id, user_id, media_id,
  gut_rating, gut_rated_at, watched_on,
  detailed_enjoyment, detailed_impact, detailed_recommend, detailed_watch_again, detailed_rated_at,
  notes, notes_spoiler, weight, theater_visit_count, created_at, updated_at,
  media:media_id (id, tmdb_id, media_type, title, poster_path, year, genres,
    movies:movies (id, runtime),
    tv_shows:tv_shows (id, status, next_air_date, network, upcoming_season_number, upcoming_release_date, release_info_last_checked_at),
    seasons:seasons (id, season_number, name, air_year, episode_count, episode_runtime, air_date)
  )`

export interface FlatSeason {
  id: string
  season_number: number
  name: string | null
  air_year: number | null
  episode_count: number | null
  episode_runtime: number | null
  air_date: string | null
}

export interface FlatEntry {
  id: string
  user_id: string
  media_id: string
  tmdb_id: number
  media_type: string
  title: string
  poster_path: string | null
  year: number | null
  genres: string[] | null
  status: string | null
  next_air_date: string | null
  upcoming_season_number: number | null
  upcoming_release_date: string | null
  release_info_last_checked_at: string | null
  runtime: number | null
  network: string | null
  total_episodes: number
  seasons: FlatSeason[]
  gut_rating: number | null
  gut_rated_at: string | null
  watched_on: string | null
  detailed_enjoyment: number | null
  detailed_impact: number | null
  detailed_recommend: number | null
  detailed_watch_again: number | null
  detailed_rated_at: string | null
  notes: string | null
  notes_spoiler: boolean
  weight: number
  theater_visit_count: number
  created_at: string
  updated_at: string
}

export function flattenEntry(row: any, dnfSeasonKeys?: Set<string>): FlatEntry {
  const m = row.media
  const tv = m?.tv_shows ?? null
  const movie = m?.movies ?? null
  const seasons: any[] = m?.seasons ?? []
  const totalEpisodes = seasons.reduce((sum: number, s: any) => sum + (s.episode_count ?? 0), 0)
  const totalRuntime = seasons.reduce((sum: number, s: any) => {
    if (dnfSeasonKeys?.has(`${m?.id}:${s.season_number}`)) return sum
    return sum + (s.episode_runtime ?? 0) * (s.episode_count ?? 0)
  }, 0)

  const isTv = m?.media_type === "tv"

  return {
    id: row.id,
    user_id: row.user_id,
    media_id: m?.id ?? "",
    tmdb_id: m?.tmdb_id ?? 0,
    media_type: m?.media_type ?? "",
    title: m?.title ?? "",
    poster_path: m?.poster_path ?? null,
    year: m?.year ?? null,
    genres: m?.genres ?? null,
    status: isTv ? (tv?.status ?? null) : null,
    next_air_date: isTv ? (tv?.next_air_date ?? null) : null,
    upcoming_season_number: isTv ? (tv?.upcoming_season_number ?? null) : null,
    upcoming_release_date: isTv ? (tv?.upcoming_release_date ?? null) : null,
    release_info_last_checked_at: isTv ? (tv?.release_info_last_checked_at ?? null) : null,
    runtime: isTv ? totalRuntime || null : (movie?.runtime ?? null),
    network: isTv ? (tv?.network ?? null) : null,
    total_episodes: isTv ? totalEpisodes : 0,
    seasons: isTv ? seasons.map((s) => ({
      id: s.id,
      season_number: s.season_number,
      name: s.name ?? null,
      air_year: s.air_year ?? null,
      episode_count: s.episode_count ?? null,
      episode_runtime: s.episode_runtime ?? null,
      air_date: s.air_date ?? null,
    })) : [],
    gut_rating: row.gut_rating,
    gut_rated_at: row.gut_rated_at,
    watched_on: row.watched_on ?? null,
    detailed_enjoyment: row.detailed_enjoyment,
    detailed_impact: row.detailed_impact,
    detailed_recommend: row.detailed_recommend,
    detailed_watch_again: row.detailed_watch_again,
    detailed_rated_at: row.detailed_rated_at,
    notes: row.notes,
    notes_spoiler: row.notes_spoiler === true,
    weight: row.weight,
    theater_visit_count: typeof row.theater_visit_count === "number" ? row.theater_visit_count : 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export function flattenEntries(rows: any[] | null, dnfSeasonKeys?: Set<string>): FlatEntry[] {
  return (rows || []).map((row) => flattenEntry(row, dnfSeasonKeys))
}

export async function fetchDnfSeasonKeys(supabase: SupabaseClient, userId: string): Promise<Set<string>> {
  const keys = new Set<string>()
  const { data } = await supabase
    .from("season_ratings")
    .select("media_id, season_number")
    .eq("user_id", userId)
    .eq("dnf", true)
  for (const row of data ?? []) {
    keys.add(`${row.media_id}:${row.season_number}`)
  }
  return keys
}
