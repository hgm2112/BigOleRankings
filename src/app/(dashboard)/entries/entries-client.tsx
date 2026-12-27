"use client"

import { useState, useMemo, useRef, useEffect, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { EntryCard } from "@/components/entry-card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import Link from "next/link"
import { Plus, Search, X } from "lucide-react"

interface SeasonRating {
  media_id: string
  season_number: number
  rating: number | null
  dnf: boolean
}

interface SupabaseEntry {
  id: string
  title: string
  media_type: string
  poster_path: string | null
  year: number | null
  gut_rating: number | null
  detailed_enjoyment: number | null
  detailed_impact: number | null
  detailed_recommend: number | null
  detailed_watch_again: number | null
  notes: string | null
  notes_spoiler?: boolean | null
  created_at: string
  status?: string | null
  media_id?: string
  seasons?: { season_number: number; name: string | null; air_year: number | null; episode_count: number | null }[]
}

interface Props {
  entries: SupabaseEntry[]
  userId: string
  seasonRatings?: SeasonRating[]
  initialSort?: string
  initialDir?: string
  title?: string
  description?: ReactNode
  showAddButton?: boolean
  readOnly?: boolean
  basePath?: string
  viewerRatedMediaIds?: string[]
}

export function EntriesClient({ entries, userId, seasonRatings = [], initialSort, initialDir, title = "My Ratings", description = "It's mine, my own. My precious! ... ratings", showAddButton = true, readOnly = false, basePath = "/entries", viewerRatedMediaIds = [] }: Props) {
  const router = useRouter()
  const supabase = createClient()
  const [currentEntries, setCurrentEntries] = useState(entries)
  const [sortField, setSortField] = useState(initialSort || "recent")
  const [sortDir, setSortDir] = useState(initialDir || "desc")
  const [query, setQuery] = useState("")
  const [searchExpanded, setSearchExpanded] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (searchExpanded) searchInputRef.current?.focus()
  }, [searchExpanded])

  const showOrder = !["recent", "name", "status"].includes(sortField)

  const applySort = (field: string, dir: string) => {
    setSortField(field)
    setSortDir(dir)
    const params = new URLSearchParams()
    if (field !== "recent") params.set("sort", field)
    if (dir && showOrderFor(field)) params.set("dir", dir)
    const qs = params.toString()
    router.replace(qs ? `${basePath}?${qs}` : basePath, { scroll: false })
  }

  const showOrderFor = (field: string) => !["recent", "name", "status"].includes(field)

  const updateSort = (field: string) => applySort(field, sortDir)
  const updateDir = (dir: string) => applySort(sortField, dir)

  const backQuery = (() => {
    const params = new URLSearchParams()
    params.set("back", basePath)
    if (sortField !== "recent") params.set("sort", sortField)
    if (sortDir && showOrderFor(sortField)) params.set("dir", sortDir)
    return params.toString()
  })()

  const sorted = useMemo(() => {
    const list = [...currentEntries]
    const dir = sortDir === "desc" ? -1 : 1
    const detailedTotal = (e: SupabaseEntry) =>
      e.detailed_enjoyment != null
        ? e.detailed_enjoyment! + e.detailed_impact! + e.detailed_recommend! + e.detailed_watch_again!
        : null
    const absDiff = (e: SupabaseEntry) => {
      const dt = detailedTotal(e)
      return dt != null && e.gut_rating != null ? Math.abs(dt - e.gut_rating) : null
    }
    switch (sortField) {
      case "name":
        list.sort((a, b) => a.title.localeCompare(b.title))
        break
      case "status":
        list.sort((a, b) => {
          const rank = (s: string | null | undefined) =>
            s === "Returning Series" ? 0 : s === "Canceled" ? 1 : s === "Ended" ? 2 : 3
          return rank(a.status) - rank(b.status) || a.title.localeCompare(b.title)
        })
        break
      case "gut":
        list.sort((a, b) => dir * ((a.gut_rating ?? -1) - (b.gut_rating ?? -1)))
        break
      case "detailed":
        list.sort((a, b) => dir * ((detailedTotal(a) ?? -1) - (detailedTotal(b) ?? -1)))
        break
      case "diff":
        list.sort((a, b) => dir * ((absDiff(a) ?? -999) - (absDiff(b) ?? -999)))
        break
      case "year":
        list.sort((a, b) => dir * ((a.year ?? -1) - (b.year ?? -1)))
        break
      case "watch_again":
        list.sort((a, b) => dir * ((a.detailed_watch_again ?? -1) - (b.detailed_watch_again ?? -1)))
        break
      default:
        list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    }
    return list
  }, [currentEntries, sortField, sortDir])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return sorted
    return sorted.filter((e) => e.title.toLowerCase().includes(q))
  }, [sorted, query])

  const seasonRatingsByMedia = useMemo(() => {
    const map = new Map<string, SeasonRating[]>()
    for (const sr of seasonRatings) {
      const list = map.get(sr.media_id)
      if (list) list.push(sr)
      else map.set(sr.media_id, [sr])
    }
    return map
  }, [seasonRatings])

  const totalMovies = sorted.filter((e) => e.media_type === "movie").length
  const totalTvShows = sorted.filter((e) => e.media_type === "tv").length

  const movies = filtered.filter((e) => e.media_type === "movie")
  const tvShows = filtered.filter((e) => e.media_type === "tv")

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from("ratings").delete().eq("id", id).eq("user_id", userId)
    if (!error) {
      setCurrentEntries((prev) => prev.filter((e) => e.id !== id))
      router.refresh()
    }
  }

  if (currentEntries.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-bold">{title}</h1>
            {showAddButton && <Button asChild><Link href="/entries/new"><Plus className="h-4 w-4 mr-1" />Add Entry</Link></Button>}
          </div>
          <p className="text-muted-foreground">{description}</p>
        </div>
        <div className="text-center py-12">
          <p className="text-muted-foreground">No entries yet. Start by rating a movie or TV show!</p>
          {showAddButton && (
            <Button asChild className="mt-4"><Link href="/entries/new">Add Your First Rating</Link></Button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">{title} ({currentEntries.length})</h1>
          {showAddButton && <Button asChild><Link href="/entries/new"><Plus className="h-4 w-4 mr-1" />Add Entry</Link></Button>}
        </div>
        <p className="text-muted-foreground">{description}</p>
      </div>

      <Tabs defaultValue="all">
        <div className="flex flex-wrap items-center gap-3">
          <TabsList className="mx-auto w-fit sm:mx-0 sm:w-auto">
            <TabsTrigger className="px-1 sm:px-3" value="all">All ({currentEntries.length})</TabsTrigger>
            <TabsTrigger className="px-1 sm:px-3" value="movies">Movies ({totalMovies})</TabsTrigger>
            <TabsTrigger className="px-1 sm:px-3" value="tv">TV Shows ({totalTvShows})</TabsTrigger>
          </TabsList>
          <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
            {/* Mobile: collapsed search icon */}
            {!searchExpanded && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="relative h-9 w-9 shrink-0 sm:hidden"
                aria-label="Search your ratings"
                onClick={() => setSearchExpanded(true)}
              >
                <Search className="h-4 w-4" />
                {query.trim() && (
                  <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
                )}
              </Button>
            )}
            {/* Mobile: expanded search bar */}
            {searchExpanded && (
              <div className="relative min-w-0 flex-1 sm:hidden">
                <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={searchInputRef}
                  type="search"
                  aria-label="Search your ratings"
                  placeholder="Search…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onBlur={() => {
                    if (!query.trim()) setSearchExpanded(false)
                  }}
                  className="h-9 pl-8 pr-8"
                />
                <button
                  type="button"
                  aria-label="Close search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setSearchExpanded(false)}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            {/* Desktop: always-visible search bar */}
            <div className="relative hidden w-64 sm:block">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                aria-label="Search your ratings"
                placeholder="Search…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-9 pl-8"
              />
            </div>
            <div className={`flex items-center gap-1 sm:shrink-0 sm:flex-none sm:gap-2 ${searchExpanded ? "shrink-0" : "min-w-0 flex-1 sm:min-w-0 sm:flex-none"}`}>
              <Select value={sortField} onValueChange={updateSort}>
                <SelectTrigger className={`${searchExpanded ? "w-[112px]" : "w-full min-w-0"} sm:w-[140px]`}>
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="recent">Most Recent</SelectItem>
                  <SelectItem value="name">Name</SelectItem>
                  <SelectItem value="status">Status</SelectItem>
                  <SelectItem value="gut">Gut Rating</SelectItem>
                  <SelectItem value="detailed">Detailed Rating</SelectItem>
                  <SelectItem value="diff">Gut vs Detail</SelectItem>
                  <SelectItem value="watch_again">Watch Again</SelectItem>
                  <SelectItem value="year">Year</SelectItem>
                </SelectContent>
              </Select>
              {showOrder && (
                <Select value={sortDir} onValueChange={updateDir}>
                  <SelectTrigger className={`${searchExpanded ? "w-[104px]" : "w-full min-w-0"} sm:w-[130px]`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sortField === "year" ? (
                      <>
                        <SelectItem value="desc">Newest</SelectItem>
                        <SelectItem value="asc">Oldest</SelectItem>
                      </>
                    ) : sortField === "diff" ? (
                      <>
                        <SelectItem value="desc">Biggest Gap</SelectItem>
                        <SelectItem value="asc">Smallest Gap</SelectItem>
                      </>
                    ) : (
                      <>
                        <SelectItem value="desc">High → Low</SelectItem>
                        <SelectItem value="asc">Low → High</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>
        </div>
        <TabsContent value="all" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.length === 0 ? (
            <p className="col-span-full py-8 text-center text-muted-foreground">
              No matches for &ldquo;{query.trim()}&rdquo;.
            </p>
          ) : (
            filtered.map((entry) => (
              <EntryCard key={entry.id} entry={entry} onDelete={readOnly ? undefined : handleDelete} backQuery={backQuery} readOnly={readOnly} seasonRatings={seasonRatingsByMedia.get(entry.media_id ?? "") ?? []} viewerRatedMediaIds={viewerRatedMediaIds} />
            ))
          )}
        </TabsContent>
        <TabsContent value="movies" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {movies.length === 0 ? (
            query.trim() ? (
              <p className="col-span-full py-8 text-center text-muted-foreground">
                No matches for &ldquo;{query.trim()}&rdquo;.
              </p>
            ) : null
          ) : (
            movies.map((entry) => (
              <EntryCard key={entry.id} entry={entry} onDelete={readOnly ? undefined : handleDelete} backQuery={backQuery} readOnly={readOnly} seasonRatings={seasonRatingsByMedia.get(entry.media_id ?? "") ?? []} viewerRatedMediaIds={viewerRatedMediaIds} />
            ))
          )}
        </TabsContent>
        <TabsContent value="tv" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {tvShows.length === 0 ? (
            query.trim() ? (
              <p className="col-span-full py-8 text-center text-muted-foreground">
                No matches for &ldquo;{query.trim()}&rdquo;.
              </p>
            ) : null
          ) : (
            tvShows.map((entry) => (
              <EntryCard key={entry.id} entry={entry} onDelete={readOnly ? undefined : handleDelete} backQuery={backQuery} readOnly={readOnly} seasonRatings={seasonRatingsByMedia.get(entry.media_id ?? "") ?? []} viewerRatedMediaIds={viewerRatedMediaIds} />
            ))
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
