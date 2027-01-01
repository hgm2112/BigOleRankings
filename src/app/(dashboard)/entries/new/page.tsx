"use client"

import { useState, useEffect, useRef } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { TMDSearch } from "@/components/tmdb-search"
import { GutRatingForm } from "@/components/gut-rating-form"
import { SeasonRatingsEditor, type SeasonRatingValue } from "@/components/season-ratings-editor"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { ArrowLeft, Minus, Plus, Ticket, Upload, X } from "lucide-react"
import Link from "next/link"

interface TMDBResult {
  tmdb_id: number
  title: string
  poster_path: string | null
  year: string
  media_type: string
  genres?: string[]
  runtime?: number | null
  episode_runtime?: number | null
  status?: string | null
  next_air_date?: string | null
  network?: string | null
  already_rated?: boolean
  entry_id?: string | null
  seasons?: {
    season_number: number
    name: string | null
    air_year: number | null
    episode_count: number
  }[]
}

function formatRuntime(minutes: number | null): string | null {
  if (minutes == null) return null
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m}m`
  return `${h}h ${m}m`
}

export default function NewEntryPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [selected, setSelected] = useState<TMDBResult | null>(null)
  const [alreadyRated, setAlreadyRated] = useState<{ entry_id: string; title: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [gutRating, setGutRating] = useState(50)
  const [notes, setNotes] = useState("")
  const [notesSpoiler, setNotesSpoiler] = useState(false)
  const [watchedOn, setWatchedOn] = useState(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  })
  const [seasonRatings, setSeasonRatings] = useState<SeasonRatingValue[]>([])
  const [theaterVisitCount, setTheaterVisitCount] = useState(0)
  const [theaterFiles, setTheaterFiles] = useState<Record<number, File | undefined>>({})
  const theaterFileRefs = useRef<Record<number, HTMLInputElement | null>>({})

  const tmdbIdParam = searchParams.get("tmdb_id")
  const mediaTypeParam = searchParams.get("media_type")
  const titleParam = searchParams.get("title")
  const yearParam = searchParams.get("year")
  const posterPathParam = searchParams.get("poster_path")
  const returnToParam = searchParams.get("returnTo")
  const returnTo = returnToParam && returnToParam.startsWith("/") && !returnToParam.startsWith("//") ? returnToParam : null
  const initialQ = searchParams.get("q") ?? ""
  const initialQType = searchParams.get("qType") ?? "movie"
  const detailsReturnTo = (() => {
    const params = new URLSearchParams(searchParams.toString())
    const qs = params.toString()
    return `/entries/new${qs ? `?${qs}` : ""}`
  })()

  const handleQueryChange = (q: string, t: string) => {
    const params = new URLSearchParams(searchParams.toString())
    if (q) params.set("q", q)
    else params.delete("q")
    if (t && t !== "movie") params.set("qType", t)
    else params.delete("qType")
    const qs = params.toString()
    const next = `/entries/new${qs ? `?${qs}` : ""}`
    const current = `/entries/new${searchParams.toString() ? `?${searchParams.toString()}` : ""}`
    if (next !== current) router.replace(next, { scroll: false })
  }

  const handleSeasonChange = (seasonNumber: number, rating: number | null, dnf: boolean) => {
    setSeasonRatings((prev) => {
      const rest = prev.filter((r) => r.season_number !== seasonNumber)
      if (rating == null && !dnf) return rest
      return [...rest, { season_number: seasonNumber, rating, dnf }]
    })
  }

  useEffect(() => {
    if (!tmdbIdParam || !mediaTypeParam) return

    let cancelled = false

    const load = async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()

      let existingSeasonRatings: SeasonRatingValue[] = []

      if (user) {
        const { data: mediaRow } = await supabase
          .from("media")
          .select("id")
          .eq("tmdb_id", Number(tmdbIdParam))
          .eq("media_type", mediaTypeParam)
          .maybeSingle()

        if (mediaRow) {
          const { data: ratingRow } = await supabase
            .from("ratings")
            .select("id")
            .eq("user_id", user.id)
            .eq("media_id", mediaRow.id)
            .maybeSingle()

          if (ratingRow) {
            if (!cancelled) {
              setAlreadyRated({ entry_id: ratingRow.id, title: titleParam || "" })
            }
            return
          }

          const { data: srRows } = await supabase
            .from("season_ratings")
            .select("season_number, rating, dnf")
            .eq("user_id", user.id)
            .eq("media_id", mediaRow.id)

          existingSeasonRatings = (srRows ?? [])
            .filter((r: any) => r.rating != null || r.dnf)
            .map((r: any) => ({
              season_number: r.season_number as number,
              rating: (r.rating ?? null) as number | null,
              dnf: !!r.dnf,
            }))
        }
      }

      if (cancelled) return

      const item: TMDBResult = {
        tmdb_id: Number(tmdbIdParam),
        media_type: mediaTypeParam,
        title: titleParam || "",
        year: yearParam || "",
        poster_path: posterPathParam || null,
      }
      setAlreadyRated(null)
      setSeasonRatings(existingSeasonRatings)
      setSelected({ ...item, runtime: null })
      fetch(`/api/tmdb/details?id=${item.tmdb_id}&type=${item.media_type}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((details) => {
          if (!cancelled && details) setSelected(details)
        })
        .catch(() => {})
    }

    load()
    return () => {
      cancelled = true
    }
  }, [tmdbIdParam, mediaTypeParam, titleParam, yearParam, posterPathParam])

  const handleSelect = async (item: TMDBResult) => {
    if (item.already_rated) {
      setAlreadyRated({ entry_id: item.entry_id ?? "", title: item.title })
      return
    }
    setAlreadyRated(null)
    setSelected({ ...item, runtime: null })
    setSeasonRatings([])
    setTheaterVisitCount(0)
    setTheaterFiles({})

    const selectedKey = `${item.tmdb_id}:${item.media_type}`
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()

      const detailsPromise = fetch(`/api/tmdb/details?id=${item.tmdb_id}&type=${item.media_type}`)
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null)

      let existingSeasonRatings: SeasonRatingValue[] = []
      if (user) {
        const { data: mediaRow } = await supabase
          .from("media")
          .select("id")
          .eq("tmdb_id", item.tmdb_id)
          .eq("media_type", item.media_type)
          .maybeSingle()

        if (mediaRow) {
          const { data: srRows } = await supabase
            .from("season_ratings")
            .select("season_number, rating, dnf")
            .eq("user_id", user.id)
            .eq("media_id", mediaRow.id)

          existingSeasonRatings = (srRows ?? [])
            .filter((r: any) => r.rating != null || r.dnf)
            .map((r: any) => ({
              season_number: r.season_number as number,
              rating: (r.rating ?? null) as number | null,
              dnf: !!r.dnf,
            }))
        }
      }

      const details = await detailsPromise

      // Avoid overwriting if user selected a different item while loading
      setSelected((current) => {
        if (!current) return current
        if (`${current.tmdb_id}:${current.media_type}` !== selectedKey) return current
        return details ?? current
      })
      setSeasonRatings((prev) => {
        // only apply if still on same selection context; safe to set when selection matches
        return existingSeasonRatings.length > 0 || prev.length === 0 ? existingSeasonRatings : prev
      })
    } catch {
      try {
        const res = await fetch(`/api/tmdb/details?id=${item.tmdb_id}&type=${item.media_type}`)
        if (res.ok) {
          const details = await res.json()
          setSelected((current) => {
            if (!current) return current
            if (`${current.tmdb_id}:${current.media_type}` !== selectedKey) return current
            return details
          })
        }
      } catch {
        // fall through with null runtime
      }
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const effectiveTheaterCount = selected?.media_type === "movie" ? theaterVisitCount : 0

    const res = await fetch("/api/entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tmdb_id: selected!.tmdb_id,
        media_type: selected!.media_type,
        title: selected!.title,
        poster_path: selected!.poster_path,
        year: selected!.year ? parseInt(selected!.year) : null,
        genres: selected!.genres ?? null,
        gut_rating: gutRating,
        notes,
        notes_spoiler: notesSpoiler,
        watched_on: watchedOn || null,
        runtime: selected!.runtime,
        status: selected!.status ?? null,
        next_air_date: selected!.next_air_date ?? null,
        episode_runtime: selected!.episode_runtime ?? null,
        network: selected!.network ?? null,
        seasons: selected!.seasons ?? null,
        season_ratings: seasonRatings,
        theater_visit_count: effectiveTheaterCount,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    })

    const json = await res.json()

    if (!res.ok) {
      setError(json.error || "Failed to save entry")
      setLoading(false)
      return
    }

    // Upload any theater ticket stubs (movie only). Rating was already saved.
    if (effectiveTheaterCount > 0 && json.media_id) {
      const filesToUpload = Array.from({ length: effectiveTheaterCount }, (_, i) => ({ slot: i + 1, file: theaterFiles[i + 1] })).filter((x) => x.file) as { slot: number; file: File }[]
      if (filesToUpload.length > 0) {
        const supabase = createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          for (const { slot, file } of filesToUpload) {
            const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg"
            const path = `${user.id}/${json.media_id}/slot-${slot}-${Date.now()}.${ext}`
            const { error: upErr } = await supabase.storage.from("ticket-stubs").upload(path, file, { upsert: false, contentType: file.type, cacheControl: "3600" })
            if (upErr) {
              setError(`Rating saved, but a ticket photo failed to upload: ${upErr.message}`)
              setLoading(false)
              return
            }
            const { error: insErr } = await supabase.from("rating_theater_tickets").insert({ user_id: user.id, media_id: json.media_id, slot, image_path: path })
            if (insErr) {
              setError(`Rating saved, but a ticket photo failed to save: ${insErr.message}`)
              setLoading(false)
              return
            }
          }
        }
      }
    }

    router.push(returnTo ?? "/entries")
    router.refresh()
  }

  if (alreadyRated) {
    return (
      <div className="max-w-lg mx-auto space-y-6">
        {returnTo ? (
          <Button variant="ghost" size="sm" asChild>
            <Link href={returnTo}><ArrowLeft className="h-4 w-4 mr-1" />Back</Link>
          </Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => setAlreadyRated(null)}>
            <ArrowLeft className="h-4 w-4 mr-1" />Back to search
          </Button>
        )}

        <Card>
          <CardHeader>
            <CardTitle>{alreadyRated.title || "Already rated"}</CardTitle>
            <CardDescription>You&apos;ve already rated this title.</CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2 flex-wrap">
            {alreadyRated.entry_id ? (
              <Button asChild>
                <Link href={`/entries/${alreadyRated.entry_id}`}>View rating</Link>
              </Button>
            ) : (
              <Button asChild>
                <Link href="/entries">Back to my ratings</Link>
              </Button>
            )}
            {returnTo && (
              <Button variant="outline" onClick={() => setAlreadyRated(null)}>Search again</Button>
            )}
          </CardContent>
        </Card>
      </div>
    )
  }

  if (selected) {
    const theaterSection = selected.media_type === "movie" ? (
      <div className="space-y-3 rounded-md border p-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <Label className="text-sm font-medium inline-flex items-center gap-2"><Ticket className="h-4 w-4" /> Saw in theaters (optional)</Label>
          </div>
          <Switch
            checked={theaterVisitCount > 0}
            onCheckedChange={(checked) => {
              if (checked) {
                setTheaterVisitCount((c) => (c > 0 ? c : 1))
              } else {
                setTheaterVisitCount(0)
                setTheaterFiles({})
              }
            }}
            aria-label="Saw in theaters"
          />
        </div>

        {theaterVisitCount > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <Label className="text-sm min-w-24">Times in theaters</Label>
              <div className="inline-flex items-center gap-2">
                <Button type="button" variant="outline" size="icon" className="h-8 w-8" onClick={() => setTheaterVisitCount((c) => Math.max(1, c - 1))} disabled={loading || theaterVisitCount <= 1}>
                  <Minus className="h-4 w-4" />
                </Button>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={theaterVisitCount}
                  onChange={(e) => {
                    const n = Math.max(1, Math.min(20, Math.floor(Number(e.target.value || 1))))
                    setTheaterVisitCount(n)
                    setTheaterFiles((prev) => {
                      const next: Record<number, File | undefined> = {}
                      for (const [k, v] of Object.entries(prev)) { const slot = Number(k); if (slot <= n) next[slot] = v }
                      return next
                    })
                  }}
                  className="w-20 h-8 text-center tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  disabled={loading}
                />
                <Button type="button" variant="outline" size="icon" className="h-8 w-8" onClick={() => setTheaterVisitCount((c) => Math.min(20, c + 1))} disabled={loading || theaterVisitCount >= 20}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-sm">Ticket stubs (optional)</Label>
              <p className="text-xs text-muted-foreground">Add 1 ticket photo per visit. Public on your profile/feed.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {Array.from({ length: theaterVisitCount }, (_, i) => i + 1).map((slot) => {
                  const file = theaterFiles[slot]
                  const preview = file ? URL.createObjectURL(file) : null
                  return (
                    <div key={slot} className="rounded-lg border p-2 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium">Ticket {slot}</span>
                        {file && (
                          <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground" onClick={() => { setTheaterFiles((prev) => { const next = { ...prev }; delete next[slot]; return next }); const inp = theaterFileRefs.current[slot]; if (inp) inp.value = "" }} disabled={loading} aria-label={`Remove ticket ${slot}`}>
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                      {preview ? (
                        <div className="relative aspect-[4/3] w-full overflow-hidden rounded bg-muted">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={preview} alt={`Ticket ${slot}`} className="h-full w-full object-cover" />
                        </div>
                      ) : (
                        <div className="aspect-[4/3] w-full rounded bg-muted/60 border border-dashed flex items-center justify-center text-muted-foreground">
                          <Ticket className="h-6 w-6" />
                        </div>
                      )}
                      <div className="flex items-center gap-2">
                        <input
                          ref={(el) => { theaterFileRefs.current[slot] = el }}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0]
                            if (!f) return
                            if (!f.type.startsWith("image/") || f.size > 8 * 1024 * 1024) {
                              setError("Ticket photo must be an image under 8 MB.")
                              return
                            }
                            setError(null)
                            setTheaterFiles((prev) => ({ ...prev, [slot]: f }))
                          }}
                        />
                        <Button type="button" variant="outline" size="sm" className="gap-1.5 h-8 text-xs" onClick={() => theaterFileRefs.current[slot]?.click()} disabled={loading}>
                          <Upload className="h-3.5 w-3.5" />
                          {file ? "Replace" : "Add photo"}
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    ) : null

    return (
      <div className="max-w-lg mx-auto space-y-6">
        {returnTo ? (
          <Button variant="ghost" size="sm" asChild>
            <Link href={returnTo}><ArrowLeft className="h-4 w-4 mr-1" />Back</Link>
          </Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => { setSelected(null); setSeasonRatings([]); setTheaterVisitCount(0); setTheaterFiles({}) }}>
            <ArrowLeft className="h-4 w-4 mr-1" />Back to search
          </Button>
        )}

        <Card>
          <CardHeader>
            <CardTitle>{selected.title}</CardTitle>
            <CardDescription>
              {selected.year} &middot; {selected.media_type === "tv" ? "TV Show" : "Movie"}
              {selected.media_type === "tv" && selected.episode_runtime != null && <> &middot; {formatRuntime(selected.episode_runtime)}/episode</>}
              {selected.media_type !== "tv" && selected.runtime != null && <> &middot; {formatRuntime(selected.runtime)}</>}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              <GutRatingForm
                gutRating={gutRating}
                notes={notes}
                notesSpoiler={notesSpoiler}
                watchedOn={watchedOn}
                onGutRatingChange={setGutRating}
                onNotesChange={setNotes}
                onNotesSpoilerChange={setNotesSpoiler}
                onWatchedOnChange={setWatchedOn}
                middleSection={theaterSection}
              />
              <div className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                Trust your gut. Or don&apos;t... but here is where you can decide what quick rating you would give this show or movie. This is a way to express your overall impression of an entry. Try not to be rash... but trust your intuition. Hint: there is always the detailed rating. Come back in about a week and break it down by enjoyment, impact, recommend, and watch again.
              </div>
              {selected.media_type === "tv" && selected.seasons !== undefined && (
                <>
                  <Separator />
                  <div>
                    <h3 className="font-semibold">Seasons</h3>
                    <SeasonRatingsEditor
                      seasons={selected.seasons}
                      ratings={seasonRatings}
                      onChange={handleSeasonChange}
                    />
                  </div>
                </>
              )}
              <Button type="submit" disabled={loading}>
                {loading ? "Saving..." : "Save Rating"}
              </Button>
              {error && <p className="text-sm text-destructive">{error}</p>}
            </form>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="max-w-lg mx-auto space-y-6">
      <div>
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">Add New Rating</h1>
          <Button variant="ghost" size="sm" asChild>
            <Link href={returnTo ?? "/entries"}><ArrowLeft className="h-4 w-4 mr-1" />Back</Link>
          </Button>
        </div>
        <p className="text-muted-foreground">Hey whatcha got there? Something new?</p>
      </div>

      <Card>
        <CardContent className="pt-6">
          <TMDSearch
            onSelect={handleSelect}
            initialQuery={initialQ}
            initialType={initialQType}
            detailsReturnTo={detailsReturnTo}
            onQueryChange={handleQueryChange}
          />
        </CardContent>
      </Card>
    </div>
  )
}
