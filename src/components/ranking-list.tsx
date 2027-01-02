"use client"

import Image from "next/image"
import Link from "next/link"
import { StatusBadge } from "@/components/status-badge"
import { ScoreChip } from "@/components/score-chip"
import { PosterLightbox } from "@/components/poster-lightbox"
import { useCustomization } from "@/components/customization-provider"
import { Film, Tv, Ticket } from "lucide-react"

interface RankedEntry {
  id: string
  title: string
  media_type: string
  poster_path: string | null
  year: number | null
  score: number
  gut_rating: number | null
  status?: string | null
  theater_visit_count?: number | null
}

interface RankingListProps {
  title: string
  entries: RankedEntry[]
  type?: "best" | "worst"
  backPath?: string
}

export function RankingList({ title, entries, type = "best", backPath }: RankingListProps) {
  const { prefs } = useCustomization()

  if (entries.length === 0) {
    return (
      <div className="space-y-2">
        {title ? <h3 className="font-semibold text-sm">{title}</h3> : null}
        <p className="text-sm text-muted-foreground">No entries yet.</p>
      </div>
    )
  }

  return (
    <div className={title ? "space-y-2" : ""}>
      {title ? <h3 className="font-semibold text-sm">{title}</h3> : null}
      <div className="space-y-1">
        {entries.map((entry, index) => {
          const posterUrl = entry.poster_path
            ? `https://image.tmdb.org/t/p/w154${entry.poster_path}`
            : null

          return (
            <div
              key={entry.id}
              className="flex items-center gap-2 pl-0 pr-0 sm:px-1.5 py-1.5 rounded-md hover:bg-accent transition-colors"
            >
              <span className={`text-sm font-bold w-4 sm:w-5 text-right shrink-0 mr-1 sm:mr-0 ${type === "worst" ? "text-destructive" : "text-green-600"}`}>
                {index + 1}
              </span>
              {posterUrl ? (
                <PosterLightbox posterPath={entry.poster_path} alt={entry.title} className="block rounded flex-shrink-0">
                  <Image src={posterUrl} alt={entry.title} width={28} height={42} quality={90} className="rounded object-cover" />
                </PosterLightbox>
              ) : (
                <div className="w-[28px] h-[42px] rounded bg-muted flex items-center justify-center flex-shrink-0">
                  {entry.media_type === "tv" ? <Tv className="h-3 w-3" /> : <Film className="h-3 w-3" />}
                </div>
              )}
              <Link href={backPath ? `/entries/${entry.id}?back=${encodeURIComponent(backPath)}` : `/entries/${entry.id}`} className="flex items-center gap-2 flex-1 min-w-0">
                <span className="text-sm truncate flex-1">{entry.title}</span>
                <StatusBadge status={entry.status ?? null} mediaType={entry.media_type} />
                {entry.media_type === "movie" && (entry.theater_visit_count ?? 0) > 0 && (
                  <span className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400 border-amber-500/30 bg-amber-500/10 whitespace-nowrap" title={`Saw in theaters ${entry.theater_visit_count} time${entry.theater_visit_count === 1 ? "" : "s"}`}>
                    <Ticket className="h-3 w-3" />
                    <span className="tabular-nums">{entry.theater_visit_count}x</span>
                  </span>
                )}
                {prefs.score_chips ? (
                  <ScoreChip value={entry.score} />
                ) : (
                  <span className="text-sm font-medium tabular-nums">{entry.score}</span>
                )}
              </Link>
            </div>
          )
        })}
      </div>
    </div>
  )
}
