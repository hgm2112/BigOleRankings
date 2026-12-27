"use client"

import { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { GutRatingForm } from "@/components/gut-rating-form"
import { DetailedRatingForm } from "@/components/detailed-rating-form"
import { SeasonRatingsEditor, type SeasonRatingValue } from "@/components/season-ratings-editor"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { ArrowLeft, Trash2, Plus, X } from "lucide-react"
import Link from "next/link"
import { use } from "react"
import { ENTRY_SELECT, flattenEntry } from "@/lib/entry-queries"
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

export default function EditEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const searchParams = useSearchParams()
  const supabase = createClient()
  const returnToParam = searchParams.get("returnTo")
  const returnTo = returnToParam && returnToParam.startsWith("/") && !returnToParam.startsWith("//") ? returnToParam : null
  const [entry, setEntry] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [gutRating, setGutRating] = useState(50)
  const [initialGutRating, setInitialGutRating] = useState<number | null>(null)
  const [notes, setNotes] = useState("")
  const [notesSpoiler, setNotesSpoiler] = useState(false)
  const [watchedOn, setWatchedOn] = useState(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  })
  const [extraWatchedDates, setExtraWatchedDates] = useState<string[]>([])
  const [weight, setWeight] = useState(0)
  const [enjoyment, setEnjoyment] = useState(30)
  const [impact, setImpact] = useState(10)
  const [recommend, setRecommend] = useState(5)
  const [watchAgain, setWatchAgain] = useState(5)
  const [seasonRatings, setSeasonRatings] = useState<SeasonRatingValue[]>([])
  const [initialSeasonRatings, setInitialSeasonRatings] = useState<SeasonRatingValue[]>([])
  const [initialDetailed, setInitialDetailed] = useState({ enjoyment: 30, impact: 10, recommend: 5, watchAgain: 5 })
  const [hadDetailed, setHadDetailed] = useState(false)

  const handleSeasonChange = (seasonNumber: number, rating: number | null, dnf: boolean) => {
    setSeasonRatings((prev) => {
      const rest = prev.filter((r) => r.season_number !== seasonNumber)
      if (rating == null && !dnf) return rest
      return [...rest, { season_number: seasonNumber, rating, dnf }]
    })
  }

  useEffect(() => {
    const fetchEntry = async () => {
      const { data, error } = await supabase
        .from("ratings")
        .select(ENTRY_SELECT)
        .eq("id", id)
        .single()

      if (error || !data) {
        router.push("/entries")
        return
      }
      const entry = flattenEntry(data)
      setEntry(entry)
      setGutRating(entry.gut_rating ?? 50)
      setInitialGutRating(entry.gut_rating ?? null)
      setNotes(entry.notes ?? "")
      setNotesSpoiler(entry.notes_spoiler === true)
      const initialWatchedOn = entry.watched_on || (entry.gut_rated_at ? (() => { const dt = new Date(entry.gut_rated_at); return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,"0")}-${String(dt.getDate()).padStart(2,"0")}` })() : null)
      if (initialWatchedOn) setWatchedOn(initialWatchedOn)

      const { data: { user: watchUser } } = await supabase.auth.getUser()
      if (watchUser && entry.media_id) {
        const { data: wdRows } = await supabase
          .from("rating_watch_dates")
          .select("watched_on")
          .eq("user_id", watchUser.id)
          .eq("media_id", entry.media_id)
          .order("watched_on", { ascending: false })
        const dates = Array.from(new Set(((wdRows ?? []) as Array<{watched_on: string}>).map(r => r.watched_on).filter(Boolean)))
        if (dates.length > 0) {
          setExtraWatchedDates(dates)
          setWatchedOn(dates[0])
        } else if (initialWatchedOn) {
          setExtraWatchedDates([initialWatchedOn])
        }
      } else if (initialWatchedOn) {
        setExtraWatchedDates([initialWatchedOn])
      }
      setWeight(entry.weight ?? 0)
      setEnjoyment(entry.detailed_enjoyment ?? 30)
      setImpact(entry.detailed_impact ?? 10)
      setRecommend(entry.detailed_recommend ?? 5)
      setWatchAgain(entry.detailed_watch_again ?? 5)
      const hasDet = entry.detailed_enjoyment != null
      setHadDetailed(hasDet)
      setInitialDetailed({
        enjoyment: entry.detailed_enjoyment ?? 30,
        impact: entry.detailed_impact ?? 10,
        recommend: entry.detailed_recommend ?? 5,
        watchAgain: entry.detailed_watch_again ?? 5,
      })

      if (entry.media_type === "tv") {
        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          const { data: srRows } = await supabase
            .from("season_ratings")
            .select("season_number, rating, dnf")
            .eq("user_id", user.id)
            .eq("media_id", entry.media_id)
            .order("season_number")
          const initial = (srRows ?? []) as SeasonRatingValue[]
          setInitialSeasonRatings(initial)
          setSeasonRatings(initial)
        }
      }

      setLoading(false)
    }
    fetchEntry()
  }, [id, supabase, router])

  const addWatchedDate = () => {
    const d = new Date()
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
    setExtraWatchedDates((prev) => [today, ...prev])
    setWatchedOn(today)
  }
  const updateWatchedDate = (idx: number, value: string) => {
    setExtraWatchedDates((prev) => {
      const next = [...prev]
      next[idx] = value
      const sorted = [...next].filter(Boolean).sort().reverse()
      if (sorted[0]) setWatchedOn(sorted[0])
      return next
    })
  }
  const removeWatchedDate = (idx: number) => {
    setExtraWatchedDates((prev) => {
      const next = prev.filter((_, i) => i !== idx)
      const sorted = [...next].filter(Boolean).sort().reverse()
      if (sorted[0]) setWatchedOn(sorted[0])
      return next.length > 0 ? next : prev
    })
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)

    const detailedChanged =
      hadDetailed &&
      (enjoyment !== initialDetailed.enjoyment ||
        impact !== initialDetailed.impact ||
        recommend !== initialDetailed.recommend ||
        watchAgain !== initialDetailed.watchAgain)

    const { error: updateError } = await supabase
      .from("ratings")
      .update({
        gut_rating: gutRating,
        notes,
        notes_spoiler: notesSpoiler,
        watched_on: watchedOn || null,
        weight,
        updated_at: new Date().toISOString(),
        ...(detailedChanged
          ? {
              detailed_enjoyment: enjoyment,
              detailed_impact: impact,
              detailed_recommend: recommend,
              detailed_watch_again: watchAgain,
              detailed_rated_at: new Date().toISOString(),
            }
          : {}),
      })
      .eq("id", id)

    if (updateError) {
      setError(updateError.message)
      setSaving(false)
      return
    }

    const { data: { user: saveUser } } = await supabase.auth.getUser()
    if (saveUser && entry?.media_id) {
      const cleaned = Array.from(new Set(extraWatchedDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort().reverse()
      const latest = cleaned[0] || null
      const { error: watchDeleteError } = await supabase
        .from("rating_watch_dates")
        .delete()
        .eq("user_id", saveUser.id)
        .eq("media_id", entry.media_id)
      if (watchDeleteError) {
        setError(`Rating saved, but watched dates failed to save: ${watchDeleteError.message}`)
        setSaving(false)
        return
      }
      if (cleaned.length > 0) {
        const { error: watchInsertError } = await supabase
          .from("rating_watch_dates")
          .insert(cleaned.map((d) => ({ user_id: saveUser.id, media_id: entry.media_id, watched_on: d })))
        if (watchInsertError) {
          setError(`Rating saved, but watched dates failed to save: ${watchInsertError.message}`)
          setSaving(false)
          return
        }
      }
      const { error: watchedOnError } = await supabase.from("ratings").update({ watched_on: latest }).eq("id", id)
      if (watchedOnError) {
        setError(`Rating saved, but watched date failed to save: ${watchedOnError.message}`)
        setSaving(false)
        return
      }
    }

    // Record rating history for actual changes (best-effort, non-blocking for save).
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        const scope = entry.media_type === "movie" ? "movie_overall" : "tv_overall"
        const historyRows: Record<string, unknown>[] = []
        if (initialGutRating != null && gutRating !== initialGutRating) {
          historyRows.push({
            user_id: user.id,
            media_id: entry.media_id,
            season_number: null,
            rating_scope: scope,
            rating_kind: "gut",
            prev_gut: initialGutRating,
            new_gut: gutRating,
            source: "entry_edit",
          })
        }
        if (
          hadDetailed &&
          detailedChanged &&
          (entry.detailed_enjoyment != null && entry.detailed_impact != null && entry.detailed_recommend != null && entry.detailed_watch_again != null)
        ) {
          historyRows.push({
            user_id: user.id,
            media_id: entry.media_id,
            season_number: null,
            rating_scope: scope,
            rating_kind: "detailed",
            prev_detailed_enjoyment: entry.detailed_enjoyment,
            prev_detailed_impact: entry.detailed_impact,
            prev_detailed_recommend: entry.detailed_recommend,
            prev_detailed_watch_again: entry.detailed_watch_again,
            new_detailed_enjoyment: enjoyment,
            new_detailed_impact: impact,
            new_detailed_recommend: recommend,
            new_detailed_watch_again: watchAgain,
            source: "entry_edit",
          })
        }
        if (historyRows.length > 0) {
          await supabase.from("rating_history").insert(historyRows)
        }
      }
    } catch (e) {
      console.error("Failed to record rating history", e)
    }

    if (entry.media_type === "tv" && (seasonRatings.length > 0 || initialSeasonRatings.length > 0)) {
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        const stagedKeys = new Set(seasonRatings.map((r) => r.season_number))
        const toDelete = initialSeasonRatings.map((r) => r.season_number).filter((n) => !stagedKeys.has(n))
        const initialBySeason = new Map(initialSeasonRatings.map((r) => [r.season_number, r]))
        const toUpsert = seasonRatings.filter((r) => {
          const init = initialBySeason.get(r.season_number)
          return !init || init.rating !== r.rating || init.dnf !== r.dnf
        })

        if (toDelete.length > 0) {
          const { error: deleteError } = await supabase
            .from("season_ratings")
            .delete()
            .eq("user_id", user.id)
            .eq("media_id", entry.media_id)
            .in("season_number", toDelete)
          if (deleteError) {
            setError(`Rating saved, but season ratings failed: ${deleteError.message}`)
            setSaving(false)
            return
          }
        }

        // Log season rating changes (including removals) as actual state changes.
        try {
          const seasonHistory: Record<string, unknown>[] = []
          for (const sn of toDelete) {
            const prev = initialBySeason.get(sn)
            if (!prev) continue
            seasonHistory.push({
              user_id: user.id,
              media_id: entry.media_id,
              season_number: sn,
              rating_scope: "tv_season",
              rating_kind: "season",
              prev_season_rating: prev.rating ?? null,
              prev_season_dnf: !!prev.dnf,
              new_season_rating: null,
              new_season_dnf: false,
              source: "entry_edit",
            })
          }
          for (const r of toUpsert) {
            const prev = initialBySeason.get(r.season_number)
            const prevRating = prev?.rating ?? null
            const prevDnf = prev ? !!prev.dnf : false
            const newRating = r.rating ?? null
            const newDnf = !!r.dnf
            if (prev && prevRating === newRating && prevDnf === newDnf) continue
            seasonHistory.push({
              user_id: user.id,
              media_id: entry.media_id,
              season_number: r.season_number,
              rating_scope: "tv_season",
              rating_kind: "season",
              prev_season_rating: prevRating,
              prev_season_dnf: prevDnf,
              new_season_rating: newRating,
              new_season_dnf: newDnf,
              source: "entry_edit",
            })
          }
          if (seasonHistory.length > 0) {
            await supabase.from("rating_history").insert(seasonHistory)
          }
        } catch (e) {
          console.error("Failed to record season rating history", e)
        }

        if (toUpsert.length > 0) {
          const { error: seasonError } = await supabase
            .from("season_ratings")
            .upsert(
              toUpsert.map((r) => ({
                user_id: user.id,
                media_id: entry.media_id,
                season_number: r.season_number,
                rating: r.rating,
                dnf: r.dnf,
                updated_at: new Date().toISOString(),
              })),
              { onConflict: "user_id,media_id,season_number" }
            )
          if (seasonError) {
            setError(`Rating saved, but season ratings failed: ${seasonError.message}`)
            setSaving(false)
            return
          }

          const dnfSeasons = toUpsert.filter((r) => r.dnf === true).map((r) => r.season_number)
          if (dnfSeasons.length > 0) {
            try {
              const res = await fetch("/api/season-ratings/sync-dnf", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ media_id: entry.media_id, season_numbers: dnfSeasons }),
              })
              if (!res.ok) {
                const body = await res.json().catch(() => ({}))
                console.error("Failed to sync DNF to watch period", { status: res.status, body })
              }
            } catch (e) {
              console.error("Failed to sync DNF to watch period", e)
            }
          }
        }
      }
    }

    // Cancel any pending detailed rating reminder only when a detailed rating is completed
    const detailedComplete = hadDetailed
    if (detailedComplete) {
      try {
        const { data: { user: currentUser } } = await supabase.auth.getUser()
        if (currentUser && entry?.media_id) {
          await supabase
            .from("scheduled_reminders")
            .delete()
            .eq("user_id", currentUser.id)
            .eq("target_id", entry.media_id)
            .eq("target_type", "detailed_rating")
        }
      } catch (e) {
        console.error("Failed to cancel scheduled reminder on save", e)
      }
    }

    router.push(`/entries/${id}`)
    router.refresh()
  }

  const handleDelete = async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    const { error } = await supabase
      .from("ratings")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)

    if (!error) {
      // Also remove any scheduled reminder
      try {
        await supabase
          .from("scheduled_reminders")
          .delete()
          .eq("user_id", user.id)
          .eq("target_id", entry.media_id)
          .eq("target_type", "detailed_rating")
      } catch {}

      router.push("/entries")
      router.refresh()
    }
  }

  if (loading) {
    return <div className="text-center py-8 text-muted-foreground">Loading...</div>
  }

  return (
    <div className="max-w-lg mx-auto space-y-6">
      <Button variant="ghost" size="sm" asChild>
        <Link href={returnTo ?? `/entries/${id}`}><ArrowLeft className="h-4 w-4 mr-1" />Back</Link>
      </Button>

      <Card>
        <CardHeader>
          <CardTitle>Edit {entry.title}</CardTitle>
          <CardDescription>Update your ratings and notes</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-6">
            <GutRatingForm
              gutRating={gutRating}
              notes={notes}
              notesSpoiler={notesSpoiler}
              onGutRatingChange={setGutRating}
              onNotesChange={setNotes}
              onNotesSpoilerChange={setNotesSpoiler}
            />

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label>Last watched dates</Label>
                <Button type="button" variant="outline" size="sm" onClick={addWatchedDate}>
                  <Plus className="h-4 w-4 mr-1" />Add date
                </Button>
              </div>
              <div className="space-y-2">
                {extraWatchedDates.map((d, idx) => (
                  <div key={`${idx}-${d}`} className="flex items-center gap-2 flex-wrap">
                    <Input
                      type="date"
                      value={d}
                      onChange={(e) => updateWatchedDate(idx, e.target.value)}
                      className="max-w-xs"
                    />
                    {extraWatchedDates.length > 1 && (
                      <Button type="button" variant="ghost" size="icon" onClick={() => removeWatchedDate(idx)} aria-label="Remove date">
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                    {d === watchedOn && <span className="text-xs text-muted-foreground">(last watched)</span>}
                  </div>
                ))}
              </div>
            </div>

            {hadDetailed && (
              <>
                <Separator />
                <h3 className="font-semibold">Detailed Rating</h3>
                <DetailedRatingForm
                  enjoyment={enjoyment}
                  impact={impact}
                  recommend={recommend}
                  watchAgain={watchAgain}
                  onEnjoymentChange={setEnjoyment}
                  onImpactChange={setImpact}
                  onRecommendChange={setRecommend}
                  onWatchAgainChange={setWatchAgain}
                  gutRating={gutRating}
                />
              </>
            )}

            {entry.media_type === "tv" && (
              <>
                <Separator />
                <div>
                  <h3 className="font-semibold">Seasons</h3>
                  <SeasonRatingsEditor
                    seasons={entry.seasons}
                    ratings={seasonRatings}
                    onChange={handleSeasonChange}
                  />
                </div>
              </>
            )}

            <Separator />
            <div>
              <Label htmlFor="weight" className="text-sm font-medium">
                Tiebreaker Weight: {weight}
              </Label>
              <Slider
                id="weight"
                min={0}
                max={100}
                step={1}
                value={[weight]}
                onValueChange={([v]) => setWeight(v)}
                className="mt-2"
              />
              <p className="text-xs text-muted-foreground mt-1">
                Higher weight ranks this entry above others with the same score.
              </p>
            </div>

            <div className="flex items-center justify-between gap-4">
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save Changes"}
              </Button>

              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="outline" className="text-destructive">
                    <Trash2 className="h-4 w-4 mr-1" />Delete
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Delete Entry</DialogTitle>
                    <DialogDescription>
                      Are you sure you want to delete &ldquo;{entry.title}&rdquo;? This cannot be undone.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <DialogClose asChild>
                      <Button variant="outline">Cancel</Button>
                    </DialogClose>
                    <Button variant="destructive" onClick={handleDelete}>Delete</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
