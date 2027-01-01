import { createClient } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import { notFound } from "next/navigation"
import { EntryDetailClient } from "./entry-detail-client"
import { ENTRY_SELECT, flattenEntry } from "@/lib/entry-queries"
import { fetchManualRewatchCounts, fetchMovieRewatchCount, fetchRatingHistory, fetchTvWatchStats } from "@/lib/rewatch"
import { getWatchlistEligibilityForMediaId } from "@/lib/watchlist"

export default async function EntryDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sort?: string; dir?: string; back?: string }> }) {
  const { id } = await params
  const query = await searchParams
  const backParams = new URLSearchParams()
  if (query.sort && query.sort !== "recent") backParams.set("sort", query.sort)
  if (query.dir) backParams.set("dir", query.dir)
  const backBase = query.back && query.back.startsWith("/") && !query.back.startsWith("//") ? query.back : "/entries"
  const backUrl = backParams.toString() ? `${backBase}?${backParams.toString()}` : backBase
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/login")

  const { data: row } = await supabase
    .from("ratings")
    .select(ENTRY_SELECT)
    .eq("id", id)
    .single()

  if (!row) notFound()

  const entry = flattenEntry(row)

  const { data: ownerProfile } = await supabase
    .from("profiles")
    .select("username, display_name")
    .eq("id", entry.user_id)
    .maybeSingle()

  const isOwner = user.id === entry.user_id

  const { data: myComparisonEntry } = isOwner
    ? { data: null }
    : await supabase
        .from("ratings")
        .select(ENTRY_SELECT)
        .eq("user_id", user.id)
        .eq("media_id", entry.media_id)
        .maybeSingle()

  const { data: allRatingsForMedia } = await supabase
    .from("ratings")
    .select("gut_rating, detailed_enjoyment, detailed_impact, detailed_recommend, detailed_watch_again")
    .eq("media_id", entry.media_id)

  const viewerCount = allRatingsForMedia?.length ?? 0
  let gutSum = 0
  let gutCount = 0
  let detailedSum = 0
  let detailedCount = 0
  for (const r of allRatingsForMedia ?? []) {
    if (r.gut_rating != null) {
      gutSum += r.gut_rating
      gutCount++
    }
    if (
      r.detailed_enjoyment != null &&
      r.detailed_impact != null &&
      r.detailed_recommend != null &&
      r.detailed_watch_again != null
    ) {
      detailedSum += r.detailed_enjoyment + r.detailed_impact + r.detailed_recommend + r.detailed_watch_again
      detailedCount++
    }
  }
  const avgGutRating = gutCount > 0 ? Math.round((gutSum / gutCount) * 10) / 10 : null
  const avgDetailedRating = detailedCount > 0 ? Math.round((detailedSum / detailedCount) * 10) / 10 : null

  let followerRatings: {
    username: string
    display_name: string | null
    gut_rating: number
    gut_rated_at: string | null
    detailed_enjoyment: number | null
    detailed_impact: number | null
    detailed_recommend: number | null
    detailed_watch_again: number | null
    detailed_rated_at: string | null
    season_ratings: { season_number: number; rating: number | null; dnf: boolean }[]
  }[] = []

  if (isOwner) {
    const { data: followers } = await supabase
      .from("follows")
      .select("follower_id")
      .eq("following_id", user.id)

    if (followers && followers.length > 0) {
      const followerIds = followers.map(f => f.follower_id)

      const { data: followerProfiles } = await supabase
        .from("profiles")
        .select("id, username, display_name")
        .in("id", followerIds)

      const { data: followerEntries } = await supabase
        .from("ratings")
        .select("user_id, gut_rating, gut_rated_at, detailed_enjoyment, detailed_impact, detailed_recommend, detailed_watch_again, detailed_rated_at")
        .in("user_id", followerIds)
        .eq("media_id", entry.media_id)
        .not("gut_rating", "is", null)

      if (followerEntries && followerProfiles) {
        const profileMap = new Map(followerProfiles.map(p => [p.id, p]))

        let seasonRatingsByUser = new Map<string, { season_number: number; rating: number | null; dnf: boolean }[]>()
        if (entry.media_type === "tv") {
          const { data: followerSeasonRatings } = await supabase
            .from("season_ratings")
            .select("user_id, season_number, rating, dnf")
            .in("user_id", followerIds)
            .eq("media_id", entry.media_id)

          if (followerSeasonRatings) {
            seasonRatingsByUser = new Map()
            for (const sr of followerSeasonRatings) {
              const list = seasonRatingsByUser.get(sr.user_id) ?? []
              list.push({ season_number: sr.season_number, rating: sr.rating, dnf: sr.dnf })
              seasonRatingsByUser.set(sr.user_id, list)
            }
          }
        }

        followerRatings = followerEntries.map(e => {
          const profile = profileMap.get(e.user_id)
          return {
            username: profile?.username ?? "unknown",
            display_name: profile?.display_name ?? null,
            gut_rating: e.gut_rating,
            gut_rated_at: e.gut_rated_at,
            detailed_enjoyment: e.detailed_enjoyment,
            detailed_impact: e.detailed_impact,
            detailed_recommend: e.detailed_recommend,
            detailed_watch_again: e.detailed_watch_again,
            detailed_rated_at: e.detailed_rated_at,
            season_ratings: seasonRatingsByUser.get(e.user_id) ?? [],
          }
        })
      }
    }
  }

  let seasons: {
    season_number: number
    name: string | null
    air_year: number | null
    episode_count: number | null
  }[] = []

  let seasonRatings: {
    media_id: string
    season_number: number
    rating: number | null
    dnf: boolean
  }[] = []

  let mySeasonRatings: {
    media_id: string
    season_number: number
    rating: number | null
    dnf: boolean
  }[] = []

  let movieRewatchCount = 0
  let fullSeriesRewatchCount = 0
  let seasonRewatchStats: Record<number, { completed: number; additional: number }> = {}
  let ratingHistory: Awaited<ReturnType<typeof fetchRatingHistory>> = []
  let manualRewatchWhole = 0
  let manualRewatchBySeason: Record<number, number> = {}

  // Rewatch counts are derived from watch_periods (visible to authenticated users) plus manual counters.
  // Rating history is owner-private (RLS); fetch only for the entry owner when viewer is owner.
  const [historyRes, movieCountRes, tvStatsRes, manualRes] = await Promise.all([
    isOwner ? fetchRatingHistory(supabase, entry.user_id, entry.media_id) : Promise.resolve([]),
    entry.media_type === "movie"
      ? fetchMovieRewatchCount(supabase, entry.user_id, entry.media_id)
      : Promise.resolve(0),
    entry.media_type === "tv"
      ? fetchTvWatchStats(supabase, entry.user_id, entry.media_id)
      : Promise.resolve({ fullSeriesRewatchCount: 0, seasonStats: {} as Record<number, { completed: number; additional: number }> }),
    fetchManualRewatchCounts(supabase, entry.user_id, entry.media_id),
  ])
  ratingHistory = historyRes
  movieRewatchCount = movieCountRes
  fullSeriesRewatchCount = tvStatsRes.fullSeriesRewatchCount
  seasonRewatchStats = tvStatsRes.seasonStats
  manualRewatchWhole = manualRes.whole
  manualRewatchBySeason = manualRes.bySeason

  if (entry.media_type === "tv") {
    const { data: seasonRows } = await supabase
      .from("seasons")
      .select("season_number, name, air_year, episode_count")
      .eq("media_id", entry.media_id)
      .order("season_number")

    seasons = seasonRows ?? []

    const { data: seasonRatingRows } = await supabase
      .from("season_ratings")
      .select("media_id, season_number, rating, dnf")
      .eq("user_id", entry.user_id)
      .eq("media_id", entry.media_id)

    seasonRatings = seasonRatingRows ?? []

    if (!isOwner) {
      const { data: mySeasonRatingRows } = await supabase
        .from("season_ratings")
        .select("media_id, season_number, rating, dnf")
        .eq("user_id", user.id)
        .eq("media_id", entry.media_id)
        .order("season_number")

      mySeasonRatings = mySeasonRatingRows ?? []
    }
  }

  const watchlistState = await getWatchlistEligibilityForMediaId(supabase, user.id, entry.media_id)

  const { data: watchDateRows } = await supabase
    .from("rating_watch_dates")
    .select("watched_on")
    .eq("user_id", entry.user_id)
    .eq("media_id", entry.media_id)
    .order("watched_on", { ascending: false })
  const watchedDates = Array.from(new Set(((watchDateRows ?? []) as Array<{ watched_on: string }>).map((r) => r.watched_on).filter(Boolean)))

  const { data: theaterTicketRows } = entry.media_type === "movie"
    ? await supabase
        .from("rating_theater_tickets")
        .select("id, slot, image_path")
        .eq("user_id", entry.user_id)
        .eq("media_id", entry.media_id)
        .order("slot", { ascending: true })
    : { data: [] as { id: string; slot: number; image_path: string }[] }
  const theaterTickets = (theaterTicketRows ?? []) as { id: string; slot: number; image_path: string }[]

  return (
    <EntryDetailClient
      entry={entry}
      ownerProfile={ownerProfile}
      isOwner={isOwner}
      myComparisonEntry={myComparisonEntry ? flattenEntry(myComparisonEntry) : null}
      followerRatings={followerRatings}
      backUrl={backUrl}
      seasons={seasons}
      seasonRatings={seasonRatings}
      mySeasonRatings={mySeasonRatings}
      viewerCount={viewerCount ?? 0}
      avgGutRating={avgGutRating}
      avgDetailedRating={avgDetailedRating}
      movieRewatchCount={movieRewatchCount}
      fullSeriesRewatchCount={fullSeriesRewatchCount}
      seasonRewatchStats={seasonRewatchStats}
      manualRewatchWhole={manualRewatchWhole}
      manualRewatchBySeason={manualRewatchBySeason}
      ratingHistory={ratingHistory}
      watchlistState={watchlistState}
      watchedDates={watchedDates}
      theaterTickets={theaterTickets}
    />
  )
}
