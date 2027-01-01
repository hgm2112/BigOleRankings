"use client"

import { useState, type ReactNode } from "react"
import { Slider } from "@/components/ui/slider"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Pencil } from "lucide-react"

interface GutRatingFormProps {
  gutRating: number
  notes: string
  notesSpoiler?: boolean
  watchedOn?: string
  onGutRatingChange: (value: number) => void
  onNotesChange: (value: string) => void
  onNotesSpoilerChange?: (value: boolean) => void
  onWatchedOnChange?: (value: string) => void
  middleSection?: ReactNode
}

function formatWatchedDate(value: string): string {
  const [y, m, d] = value.split("-").map(Number)
  if (!y || !m || !d) return value
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"]
  return `${months[m - 1]} ${d}, ${y}`
}

export function GutRatingForm({ gutRating, notes, notesSpoiler = false, watchedOn, onGutRatingChange, onNotesChange, onNotesSpoilerChange, onWatchedOnChange, middleSection }: GutRatingFormProps) {
  const [editingWatchedOn, setEditingWatchedOn] = useState(false)

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Label>Gut Rating: {gutRating}/100</Label>
        <Slider
          value={[gutRating]}
          onValueChange={([v]) => onGutRatingChange(v)}
          min={1}
          max={100}
          step={1}
        />
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>1</span>
          <span>50</span>
          <span>100</span>
        </div>
      </div>

      {watchedOn !== undefined && onWatchedOnChange && (
        <div className="space-y-2">
          <Label>Last watched</Label>
          {!editingWatchedOn ? (
            <div className="flex items-center gap-2">
              <p className="text-sm text-muted-foreground">{formatWatchedDate(watchedOn)}</p>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setEditingWatchedOn(true)}
                aria-label="Edit watched date"
                title="Edit watched date"
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2 max-w-xs">
              <Input
                type="date"
                value={watchedOn}
                onChange={(e) => onWatchedOnChange(e.target.value)}
                className="h-9"
              />
              <Button type="button" variant="outline" size="sm" onClick={() => setEditingWatchedOn(false)}>
                Done
              </Button>
            </div>
          )}
        </div>
      )}

      {middleSection}

      <div className="space-y-2">
        <Label htmlFor="notes">Notes (optional)</Label>
        <Textarea
          id="notes"
          placeholder="Your initial thoughts..."
          value={notes}
          onChange={(e) => onNotesChange(e.target.value)}
          rows={3}
        />
        <label className="flex items-center gap-2 text-sm text-muted-foreground select-none">
          <input
            type="checkbox"
            checked={notesSpoiler}
            onChange={(e) => onNotesSpoilerChange?.(e.target.checked)}
            disabled={!onNotesSpoilerChange}
            className="h-4 w-4 rounded border-input"
          />
          Contains spoilers
        </label>
      </div>
    </div>
  )
}
