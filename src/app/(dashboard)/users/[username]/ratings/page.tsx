import { createClient } from "@/lib/supabase/server"
import { notFound, redirect } from "next/navigation"
import Link from "next/link"
import { EntriesClient } from "../../../entries/entries-client"
import { ENTRY_SELECT, flattenEntries } from "@/lib/entry-queries"

export default async function UserRatingsPage({ params, searchParams }: { params: Promise<{ username: string }>; searchParams: Promise<{ sort?: string; dir?: string }> }) {
  const { username } = await params
  const query = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect("/login")

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, username, display_name")
    .eq("username", username)
    .maybeSingle()

  if (!profile) notFound()

  const { data: entries } = await supabase
    .from("ratings")
    .select(ENTRY_SELECT)
    .eq("user_id", profile.id)
    .order("created_at", { ascending: false })

  const flatEntries = flattenEntries(entries)

  const tvMediaIds = [...new Set(flatEntries.filter((e) => e.media_type === "tv").map((e) => e.media_id))]
  const mediaIds = [...new Set(flatEntries.map((e) => e.media_id).filter(Boolean))]

  let seasonRatings: {
    media_id: string
    season_number: number
    rating: number | null
    dnf: boolean
  }[] = []

  if (tvMediaIds.length > 0) {
    const { data: rows } = await supabase
      .from("season_ratings")
      .select("media_id, season_number, rating, dnf")
      .eq("user_id", profile.id)
      .in("media_id", tvMediaIds)
    seasonRatings = rows ?? []
  }

  let viewerRatedMediaIds: string[] = []
  if (mediaIds.length > 0 && user.id !== profile.id) {
    const { data: viewerRatings } = await supabase
      .from("ratings")
      .select("media_id")
      .eq("user_id", user.id)
      .in("media_id", mediaIds)
    viewerRatedMediaIds = ((viewerRatings ?? []) as Array<{ media_id: string }>).map((r) => r.media_id).filter(Boolean)
  }

  return (
    <EntriesClient
      entries={flatEntries}
      userId={profile.id}
      seasonRatings={seasonRatings}
      initialSort={query.sort}
      initialDir={query.dir}
      title={`${profile.display_name || profile.username}'s Ratings`}
      description={
        <Link href={`/users/${profile.username}`} className="hover:underline">
          Back to {profile.display_name || profile.username}&rsquo;s dashboard
        </Link>
      }
      showAddButton={false}
      readOnly
      basePath={`/users/${profile.username}/ratings`}
      viewerRatedMediaIds={viewerRatedMediaIds}
    />
  )
}
