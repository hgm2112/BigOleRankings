"use client"

import { useMemo, useRef, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Minus, Plus, Ticket, Upload, X } from "lucide-react"

export type TheaterTicket = {
  id: string
  slot: number
  image_path: string
}

type Props = {
  mediaId: string
  mediaTitle: string
  isOwner: boolean
  mediaType: string
  initialCount: number
  initialTickets: TheaterTicket[]
  onSaved: (count: number, tickets: TheaterTicket[]) => void
  open?: boolean
  onOpenChange?: (open: boolean) => void
  hideTrigger?: boolean
}

function publicTicketUrl(path: string) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!base) return ""
  return `${base}/storage/v1/object/public/ticket-stubs/${path}`
}

export function TheaterVisitsDialog({ mediaId, mediaTitle, isOwner, mediaType, initialCount, initialTickets, onSaved, open: controlledOpen, onOpenChange, hideTrigger = false }: Props) {
  const supabase = useMemo(() => createClient(), [])
  const [internalOpen, setInternalOpen] = useState(false)
  const open = controlledOpen ?? internalOpen
  const setOpen = (v: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(v)
    onOpenChange?.(v)
  }
  const [count, setCount] = useState(initialCount)
  const [tickets, setTickets] = useState<TheaterTicket[]>(initialTickets)
  const [pendingFiles, setPendingFiles] = useState<Record<number, File | undefined>>({})
  const [removeIds, setRemoveIds] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRefs = useRef<Record<number, HTMLInputElement | null>>({})

  if (mediaType !== "movie") return null

  const reset = () => {
    setCount(initialCount)
    setTickets(initialTickets)
    setPendingFiles({})
    setRemoveIds(new Set())
    setError(null)
  }

  const visibleTickets = tickets.filter((t) => !removeIds.has(t.id))
  const slots = Array.from({ length: Math.max(0, count) }, (_, i) => i + 1)
  const existingBySlot = new Map(visibleTickets.map((t) => [t.slot, t]))
  const filledCount = slots.filter((s) => existingBySlot.has(s) || pendingFiles[s]).length
  const canLowerCount = count === 0 || filledCount <= count

  const setVisitCount = (next: number) => {
    const clamped = Math.max(0, Math.min(20, Math.floor(next)))
    setCount(clamped)
    if (clamped === 0) {
      // mark all existing for removal when turning off; pending files cleared
      setRemoveIds(new Set(tickets.map((t) => t.id)))
      setPendingFiles({})
    } else {
      // when turning back on, restore tickets that were only marked for removal by toggle-off
      setRemoveIds((prev) => {
        const nextIds = new Set(prev)
        // keep removals for slots above count only if user explicitly removed? we just restore all on re-enable
        // simpler: if coming back from 0, clear removals so tickets reappear
        if (count === 0) return new Set()
        return nextIds
      })
      // clear pending files for slots above count
      setPendingFiles((prev) => {
        const nextFiles: Record<number, File | undefined> = {}
        for (const [k, v] of Object.entries(prev)) {
          const n = Number(k)
          if (n <= clamped) nextFiles[n] = v
        }
        return nextFiles
      })
    }
  }

  const onPickFile = (slot: number, file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file.")
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("Image is too large (max 8 MB).")
      return
    }
    setError(null)
    setPendingFiles((prev) => ({ ...prev, [slot]: file }))
  }

  const removeSlot = (slot: number) => {
    const existing = existingBySlot.get(slot)
    if (existing) setRemoveIds((prev) => new Set([...prev, existing.id]))
    setPendingFiles((prev) => {
      const next = { ...prev }
      delete next[slot]
      return next
    })
    const input = fileRefs.current[slot]
    if (input) input.value = ""
  }

  const handleSave = async () => {
    if (!isOwner) return
    if (count > 0 && filledCount > count) {
      setError("Remove extra tickets before lowering the visit count.")
      return
    }
    // block lowering below number of existing uploaded tickets still kept
    const remainingExisting = visibleTickets.filter((t) => t.slot <= count)
    const remainingExistingOrPending = slots.filter((s) => (existingBySlot.get(s) && remainingExisting.some(t=>t.slot===s)) || pendingFiles[s]).length
    // simpler: if any visible existing ticket has slot > count
    const blocking = visibleTickets.some((t) => t.slot > count)
    if (blocking) {
      setError("Remove ticket photos from slots above the visit count, then save.")
      return
    }

    setSaving(true)
    setError(null)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error("Not signed in.")

      // 1) Update count on rating
      const { error: updateError } = await supabase
        .from("ratings")
        .update({ theater_visit_count: count, updated_at: new Date().toISOString() })
        .eq("user_id", user.id)
        .eq("media_id", mediaId)
      if (updateError) throw updateError

      // 2) Delete removed tickets (storage + rows)
      const toDelete = tickets.filter((t) => removeIds.has(t.id))
      if (toDelete.length > 0) {
        const paths = toDelete.map((t) => t.image_path)
        await supabase.storage.from("ticket-stubs").remove(paths)
        const { error: delErr } = await supabase
          .from("rating_theater_tickets")
          .delete()
          .in("id", toDelete.map((t) => t.id))
          .eq("user_id", user.id)
        if (delErr) throw delErr
      }

      // 3) Upload pending files and upsert rows
      const nextTickets = visibleTickets.filter((t) => t.slot <= count).map((t) => ({ ...t }))
      for (const slot of slots) {
        const file = pendingFiles[slot]
        if (!file) continue
        const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg"
        const path = `${user.id}/${mediaId}/slot-${slot}-${Date.now()}.${ext}`

        // remove existing ticket for this slot first (replace)
        const existing = nextTickets.find((t) => t.slot === slot)
        if (existing) {
          await supabase.storage.from("ticket-stubs").remove([existing.image_path])
          await supabase.from("rating_theater_tickets").delete().eq("id", existing.id).eq("user_id", user.id)
        }

        const { error: upErr } = await supabase.storage.from("ticket-stubs").upload(path, file, {
          upsert: false,
          contentType: file.type,
          cacheControl: "3600",
        })
        if (upErr) throw upErr

        const { data: row, error: insErr } = await supabase
          .from("rating_theater_tickets")
          .insert({ user_id: user.id, media_id: mediaId, slot, image_path: path })
          .select("id, slot, image_path")
          .single()
        if (insErr) throw insErr

        const withoutSlot = nextTickets.filter((t) => t.slot !== slot)
        withoutSlot.push(row as TheaterTicket)
        nextTickets.length = 0
        nextTickets.push(...withoutSlot)
      }

      // 4) Also remove any tickets above count that somehow remain (safety)
      const extra = nextTickets.filter((t) => t.slot > count)
      if (extra.length > 0) {
        await supabase.storage.from("ticket-stubs").remove(extra.map((t) => t.image_path))
        await supabase.from("rating_theater_tickets").delete().in("id", extra.map((t) => t.id)).eq("user_id", user.id)
      }

      const finalTickets = nextTickets.filter((t) => t.slot <= count).sort((a, b) => a.slot - b.slot)
      onSaved(count, finalTickets)
      setTickets(finalTickets)
      setPendingFiles({})
      setRemoveIds(new Set())
      setOpen(false)
    } catch (e: any) {
      setError(e?.message || "Failed to save theater visits.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (v) reset(); }}>
      {!hideTrigger && (
        <DialogTrigger asChild>
          <Button variant="outline" size="sm" className="gap-1.5">
            <Ticket className="h-4 w-4" />
            {count > 0 ? `In theaters ${count}x` : "Theater 🎟️"}
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-w-lg max-h-[calc(100vh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Ticket className="h-5 w-5" /> Theater visits</DialogTitle>
          <p className="font-semibold text-sm text-foreground">{mediaTitle}</p>
          <DialogDescription>
            Mark how many times you saw this movie in theaters. Ticket photos are optional and public.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
            <div>
              <Label className="text-sm font-medium">Saw in theaters</Label>
              <p className="text-xs text-muted-foreground">Theater visits count toward rewatches. If you already added these as manual rewatches, lower manual rewatches to avoid double-counting.</p>
            </div>
            <Switch
              checked={count > 0}
              onCheckedChange={(checked) => setVisitCount(checked ? (count > 0 ? count : 1) : 0)}
              disabled={saving}
              aria-label="Saw in theaters"
            />
          </div>

          {count > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <Label className="text-sm min-w-24">Times in theaters</Label>
                <div className="inline-flex items-center gap-2">
                  <Button type="button" variant="outline" size="icon" className="h-8 w-8" onClick={() => setVisitCount(count - 1)} disabled={saving || count <= 1}>
                    <Minus className="h-4 w-4" />
                  </Button>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={count}
                    onChange={(e) => setVisitCount(Number(e.target.value || 1))}
                    className="w-20 h-8 text-center tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    disabled={saving}
                  />
                  <Button type="button" variant="outline" size="icon" className="h-8 w-8" onClick={() => setVisitCount(count + 1)} disabled={saving || count >= 20}>
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-sm">Ticket stubs (optional)</Label>
                <p className="text-xs text-muted-foreground">Add 1 ticket photo per visit. Public on your profile/feed.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {slots.map((slot) => {
                    const existing = existingBySlot.get(slot)
                    const pending = pendingFiles[slot]
                    const preview = pending ? URL.createObjectURL(pending) : existing ? publicTicketUrl(existing.image_path) : null
                    return (
                      <div key={slot} className="rounded-lg border p-2 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium">Ticket {slot}</span>
                          {(existing || pending) && (
                            <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground" onClick={() => removeSlot(slot)} disabled={saving} aria-label={`Remove ticket ${slot}`}>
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
                            ref={(el) => { fileRefs.current[slot] = el }}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => onPickFile(slot, e.target.files?.[0])}
                          />
                          <Button type="button" variant="outline" size="sm" className="gap-1.5 h-8 text-xs" onClick={() => fileRefs.current[slot]?.click()} disabled={saving}>
                            <Upload className="h-3.5 w-3.5" />
                            {existing || pending ? "Replace" : "Add photo"}
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
          <Button type="button" onClick={handleSave} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function TheaterBadge({ count }: { count: number }) {
  if (count <= 0) return null
  return (
    <span
      className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20 whitespace-nowrap"
      title={`Saw in theaters ${count} time${count === 1 ? "" : "s"}`}
    >
      <Ticket className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="tabular-nums">{count}x</span>
    </span>
  )
}

export function ticketPublicUrl(path: string) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!base) return ""
  return `${base}/storage/v1/object/public/ticket-stubs/${path}`
}
