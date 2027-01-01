"use client"

import { useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/components/status-badge"
import { ScoreChip, scoreTextClass } from "@/components/score-chip"
import { MediaTypeBadge } from "@/components/media-type-badge"
import { useCustomization } from "@/components/customization-provider"
import { PosterLightbox } from "@/components/poster-lightbox"
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover"
import { Film, Tv, Trash2, Edit3, StickyNote, ChevronDown, ChevronUp, Ticket } from "lucide-react"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"

interface Entry {
  id: string
  media_id?: string
  title: string
  media_type: string
  poster_path: string | null
  year: number | null
  gut_rating: number | null
  gut_rated_at?: string | null
  watched_on?: string | null
  detailed_enjoyment: number | null
  detailed_impact: number | null
  detailed_recommend: number | null
  detailed_watch_again: number | null
  notes: string | null
  notes_spoiler?: boolean | null
  status?: string | null
  theater_visit_count?: number | null
  seasons?: { season_number: number; name: string | null; air_year: number | null; episode_count: number | null }[]
}

interface SeasonRating {
  media_id: string
  season_number: number
  rating: number | null
  dnf: boolean
}

interface EntryCardProps {
  entry: Entry
  onDelete?: (id: string) => void
  backQuery?: string
  readOnly?: boolean
  seasonRatings?: SeasonRating[]
  viewerRatedMediaIds?: string[]
}

export function EntryCard({ entry, onDelete, backQuery, readOnly = false, seasonRatings = [], viewerRatedMediaIds = [] }: EntryCardProps) {
  const [seasonsOpen, setSeasonsOpen] = useState(false)
  const [notesRevealed, setNotesRevealed] = useState(false)
  const { prefs } = useCustomization()
  const posterUrl = entry.poster_path
    ? `https://image.tmdb.org/t/p/w342${entry.poster_path}`
    : null

  const hasDetailed = entry.detailed_enjoyment !== null
  const detailedTotal = hasDetailed
    ? entry.detailed_enjoyment! + entry.detailed_impact! + entry.detailed_recommend! + entry.detailed_watch_again!
    : null

  const diff = hasDetailed && entry.gut_rating !== null ? detailedTotal! - entry.gut_rating : null

  const isTv = entry.media_type === "tv"
  const hasSeasons = isTv && (entry.seasons?.length ?? 0) > 0
  const seasonRatingMap = new Map(seasonRatings.map((sr) => [sr.season_number, sr]))
  const formatWatchedDate = (value: string): string => {
    const [y, m, d] = value.split("-").map(Number)
    if (!y || !m || !d) return value
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"]
    return `${months[m - 1]} ${d}, ${y}`
  }
  const ratedOnDay = entry.gut_rated_at
    ? (() => { const dt = new Date(entry.gut_rated_at as string); return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}` })()
    : null
  const showLastWatched = !!(entry.watched_on && (!ratedOnDay || entry.watched_on !== ratedOnDay))

  const viewerHasSeen = !!(entry.media_id && viewerRatedMediaIds.includes(entry.media_id))
  const spoilerCovered = !!(entry.notes_spoiler && readOnly && !viewerHasSeen)

  const noteButton = entry.notes ? (
    <Popover onOpenChange={(open) => { if (!open) setNotesRevealed(false) }}>
      <PopoverTrigger asChild>
        <button type="button" className="text-muted-foreground hover:text-foreground" aria-label="View note">
          <StickyNote className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 max-w-[calc(100vw-2rem)]" align="start">
        {spoilerCovered && !notesRevealed ? (
          <button
            type="button"
            className="w-full rounded-md border border-dashed p-3 text-left text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors"
            onClick={() => setNotesRevealed(true)}
          >
            SPOILERS: PRESS TO REVEAL
          </button>
        ) : (
          <div className="space-y-2">
            {spoilerCovered && notesRevealed && (
              <button
                type="button"
                className="text-xs text-muted-foreground hover:text-foreground underline"
                onClick={() => setNotesRevealed(false)}
              >
                Hide spoiler
              </button>
            )}
            <p className="text-sm whitespace-pre-wrap break-words">{entry.notes}</p>
          </div>
        )}
      </PopoverContent>
    </Popover>
  ) : null

  const seasonsLabeledButton = hasSeasons ? (
    <Button
      variant="ghost"
      size="sm"
      className="h-6 px-2 text-xs gap-1"
      onClick={() => setSeasonsOpen((o) => !o)}
      aria-expanded={seasonsOpen}
    >
      {seasonsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      Seasons
    </Button>
  ) : null

  const seasonsIconButton = hasSeasons ? (
    <Button
      variant="ghost"
      size="icon"
      className="h-6 w-6"
      onClick={() => setSeasonsOpen((o) => !o)}
      aria-expanded={seasonsOpen}
      title="Seasons"
    >
      {seasonsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
    </Button>
  ) : null

  const editButton = !readOnly ? (
    <Button variant="ghost" size="icon" className="h-6 w-6" asChild>
      <Link href={`/entries/${entry.id}/edit`}>
        <Edit3 className="h-3.5 w-3.5" />
      </Link>
    </Button>
  ) : null

  const deleteButton = !readOnly && onDelete ? (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive">
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete Entry</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete "{entry.title}"? This cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button variant="destructive" onClick={() => onDelete(entry.id)}>Delete</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ) : null

  return (
    <Card className="overflow-hidden">
      <div className="flex gap-3 p-3">
        <div className="flex flex-col flex-shrink-0">
          {posterUrl ? (
            <PosterLightbox posterPath={entry.poster_path} alt={entry.title} className="block rounded overflow-hidden">
              <div className="relative w-[77px] h-[115px] bg-muted">
                <Image
                  src={posterUrl}
                  alt={entry.title}
                  fill
                  sizes="77px"
                  quality={90}
                  className="object-cover"
                />
              </div>
            </PosterLightbox>
          ) : (
            <div className="w-[77px] h-[115px] rounded bg-muted flex items-center justify-center">
              {entry.media_type === "tv" ? <Tv className="h-6 w-6 text-muted-foreground" /> : <Film className="h-6 w-6 text-muted-foreground" />}
            </div>
          )}
          <div className="mt-1.5 flex justify-center gap-1 md:hidden">
            {noteButton}
            {editButton}
            {deleteButton}
          </div>
        </div>

        <div className="flex-1 min-w-0 flex flex-col">
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <Link
                  href={`/entries/${entry.id}${backQuery ? `?${backQuery}` : ""}`}
                  className="font-semibold hover:underline line-clamp-1"
                >
                  {entry.title}
                </Link>
                <StatusBadge status={entry.status ?? null} mediaType={entry.media_type} />
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                <span>{entry.year}</span>
                {prefs.media_badges ? (
                  <MediaTypeBadge type={entry.media_type} />
                ) : (
                  <span>{entry.media_type === "tv" ? "TV Show" : "Movie"}</span>
                )}
                {entry.media_type === "movie" && (entry.theater_visit_count ?? 0) > 0 && (
                  <span className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400 border-amber-500/30 bg-amber-500/10 whitespace-nowrap" title={`Saw in theaters ${entry.theater_visit_count} time${entry.theater_visit_count === 1 ? "" : "s"}`}>
                    <Ticket className="h-3 w-3" />
                    <span className="tabular-nums">{entry.theater_visit_count}x</span>
                  </span>
                )}
                {entry.notes && (
                  <div className="hidden md:flex">{noteButton}</div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1 md:hidden">{seasonsIconButton}</div>
          </div>

          <div className="mt-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-6 flex-shrink-0">
                <span className="w-14 text-center text-xs text-muted-foreground">Gut</span>
                {hasDetailed && <span className="w-14 text-center text-xs text-muted-foreground">Detailed</span>}
                {diff !== null && <span className="w-14 text-center text-xs text-muted-foreground">Diff</span>}
              </div>
              <div className="hidden md:flex items-center gap-1 flex-wrap justify-end min-w-0">
                {seasonsLabeledButton}
                {editButton}
                {deleteButton}
              </div>
            </div>

            <div className="flex gap-6">
              <span className={`w-14 text-center text-xl font-bold leading-tight tabular-nums ${prefs.score_chips ? scoreTextClass(entry.gut_rating, 100) : ""}`}>
                {entry.gut_rating ?? "—"}
              </span>
              {hasDetailed && (
                <span className={`w-14 text-center text-xl font-bold leading-tight tabular-nums ${prefs.score_chips ? scoreTextClass(detailedTotal, 100) : ""}`}>
                  {detailedTotal}
                </span>
              )}
              {diff !== null && (
                <span className={`w-14 text-center text-xl font-bold leading-tight tabular-nums ${diff > 0 ? "text-green-600" : diff < 0 ? "text-destructive" : ""}`}>
                  {diff > 0 ? "+" : ""}{diff}
                </span>
              )}
            </div>
          </div>

          {showLastWatched && (
            <p className="text-xs text-muted-foreground mt-1.5">Last watched: {formatWatchedDate(entry.watched_on!)}</p>
          )}

          <div className="mt-auto">
            {hasDetailed && (
            <div className="grid grid-cols-2 md:flex md:flex-wrap gap-x-4 gap-y-1 text-xs">
              <span className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Enjoyment</span>
                <span className={`font-medium tabular-nums ${prefs.score_chips ? scoreTextClass(entry.detailed_enjoyment, 60) : ""}`}>{entry.detailed_enjoyment}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Impact</span>
                <span className={`font-medium tabular-nums ${prefs.score_chips ? scoreTextClass(entry.detailed_impact, 20) : ""}`}>{entry.detailed_impact}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Recommend</span>
                <span className={`font-medium tabular-nums ${prefs.score_chips ? scoreTextClass(entry.detailed_recommend, 10) : ""}`}>{entry.detailed_recommend}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Watch Again</span>
                <span className={`font-medium tabular-nums ${prefs.score_chips ? scoreTextClass(entry.detailed_watch_again, 10) : ""}`}>{entry.detailed_watch_again}</span>
              </span>
            </div>
            )}
          </div>
        </div>
      </div>

      {seasonsOpen && hasSeasons && (
        <div className="border-t border-border/50 px-4 py-3 space-y-1.5">
          {entry.seasons!.map((s) => {
            const sr = seasonRatingMap.get(s.season_number)
            return (
              <div key={s.season_number} className="flex items-center gap-2 text-sm flex-wrap">
                <span className="font-medium">Season {s.season_number}</span>
                {s.name && s.name !== `Season ${s.season_number}` && (
                  <span className="text-xs text-muted-foreground">({s.name})</span>
                )}
                {s.air_year != null && <span className="text-xs text-muted-foreground">{s.air_year}</span>}
                {s.episode_count != null && <span className="text-xs text-muted-foreground">· {s.episode_count} episodes</span>}
                <span className="ml-auto flex items-center gap-2">
                  {sr?.dnf && <span className="font-medium text-destructive">DNF</span>}
                  {sr?.rating != null ? (
                    prefs.score_chips ? (
                      <ScoreChip value={sr.rating} max={10} />
                    ) : (
                      <span className="font-medium tabular-nums">{sr.rating}/10</span>
                    )
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}
