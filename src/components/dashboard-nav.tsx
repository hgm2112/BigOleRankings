"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import Image from "next/image"
import { useRouter, usePathname } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { LogOut, LayoutDashboard, ListVideo, Plus, Users, Settings, UserPlus, Palette, BarChart3, PlayCircle, Activity, Bookmark, CalendarDays } from "lucide-react"
import type { User as SupabaseUser } from "@supabase/supabase-js"

interface Profile {
  username: string | null
  display_name: string | null
  avatar_url: string | null
}

export function DashboardNav({ user, profile }: { user: SupabaseUser; profile: Profile | null }) {
  const router = useRouter()
  const pathname = usePathname()
  const supabase = createClient()
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    setMenuOpen(false)
  }, [pathname])

  const handleSignOut = async () => {
    setMenuOpen(false)
    await supabase.auth.signOut()
    router.push("/login")
    router.refresh()
  }

  const displayName = profile?.display_name || profile?.username || user.email?.split("@")[0] || "User"
  const initials = displayName.charAt(0).toUpperCase()

  const navLinks = [
    { href: "/dashboard", label: "Home", mobileLabel: "Home", icon: LayoutDashboard },
    { href: "/watching", label: "Watching", mobileLabel: "Watching", icon: PlayCircle },
    { href: "/watchlist", label: "Watchlist", mobileLabel: "Watchlist", icon: Bookmark },
    { href: "/upcoming", label: "Upcoming Releases", mobileLabel: "Upcoming", icon: CalendarDays },
    { href: "/entries", label: "My Ratings", mobileLabel: "Ratings", icon: ListVideo },
    { href: "/entries/new", label: "Add Rating", mobileLabel: "Add", icon: Plus },
    { href: "/stats", label: "Stats", mobileLabel: "Stats", icon: BarChart3 },
    { href: "/compare", label: "Compare", mobileLabel: "Compare", icon: Users },
    { href: "/social", label: "Social", mobileLabel: "Social", icon: UserPlus },
  ]
  const mobileNavLinks = navLinks.filter((link) => !["/compare", "/watchlist", "/upcoming", "/stats"].includes(link.href))

  return (
    <header className="border-b">
      <div className="container mx-auto flex h-14 items-center px-4">
        <Link href="/dashboard" className="mr-6 flex items-center">
          <Image
            src="/bigolerankingslogolong1.svg"
            alt="BigOleRankings"
            width={936}
            height={216}
            className="h-11 w-auto"
            priority
            unoptimized
          />
        </Link>

        <nav className="hidden md:flex items-center gap-1">
          {navLinks.map((link) => {
            const Icon = link.icon
            const isActive =
              link.href === "/entries"
                ? pathname === "/entries" ||
                  (pathname?.startsWith("/entries/") &&
                    pathname !== "/entries/new" &&
                    !pathname?.startsWith("/entries/new/"))
                : pathname === link.href || pathname?.startsWith(link.href + "/")
            return (
              <Button key={link.href} variant={isActive ? "secondary" : "ghost"} size="sm" asChild>
                <Link href={link.href}>
                  <Icon className="h-4 w-4 mr-1" />
                  {link.label}
                </Link>
              </Button>
            )
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" className="rounded-full">
                <Avatar className="h-8 w-8">
                  <AvatarImage src={profile?.avatar_url ?? undefined} />
                  <AvatarFallback>{initials}</AvatarFallback>
                </Avatar>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-56" align="end">
              <div className="space-y-1">
                <p className="text-sm font-medium">{displayName}</p>
                <p className="text-xs text-muted-foreground">{user.email}</p>
              </div>
              <Separator className="my-2" />
              <div className="flex flex-col gap-1">
                <Button variant="ghost" size="sm" className="justify-start" asChild>
                  <Link href="/customization" onClick={() => setMenuOpen(false)}><Palette className="h-4 w-4 mr-2" />Customization</Link>
                </Button>
                <Button variant="ghost" size="sm" className="justify-start" asChild>
                  <Link href="/settings" onClick={() => setMenuOpen(false)}><Settings className="h-4 w-4 mr-2" />Settings</Link>
                </Button>
                <Button variant="ghost" size="sm" className="justify-start md:hidden" asChild>
                  <Link href="/watchlist" onClick={() => setMenuOpen(false)}><Bookmark className="h-4 w-4 mr-2" />Watchlist</Link>
                </Button>
                <Button variant="ghost" size="sm" className="justify-start md:hidden" asChild>
                  <Link href="/upcoming" onClick={() => setMenuOpen(false)}><CalendarDays className="h-4 w-4 mr-2" />Upcoming Releases</Link>
                </Button>
                <Button variant="ghost" size="sm" className="justify-start md:hidden" asChild>
                  <Link href="/stats" onClick={() => setMenuOpen(false)}><BarChart3 className="h-4 w-4 mr-2" />Stats</Link>
                </Button>
                <Button variant="ghost" size="sm" className="justify-start md:hidden" asChild>
                  <Link href="/compare" onClick={() => setMenuOpen(false)}><Users className="h-4 w-4 mr-2" />Compare</Link>
                </Button>
              </div>
              <Separator className="my-2" />
              <Button variant="ghost" size="sm" className="justify-start w-full" onClick={handleSignOut}>
                <LogOut className="h-4 w-4 mr-2" />Sign Out
              </Button>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <nav className="md:hidden flex items-center justify-between gap-1 px-2 pb-2">
        {mobileNavLinks.map((link) => {
          const Icon = link.href === "/social" ? Activity : link.icon
          const isActive =
            link.href === "/entries"
              ? pathname === "/entries" ||
                (pathname?.startsWith("/entries/") &&
                  pathname !== "/entries/new" &&
                  !pathname?.startsWith("/entries/new/"))
              : pathname === link.href || pathname?.startsWith(link.href + "/")
          return (
            <Button
              key={link.href}
              variant={isActive ? "secondary" : "ghost"}
              size="sm"
              asChild
              className="flex-1 min-w-0 h-auto py-1.5 px-1"
              aria-label={link.label}
              title={link.label}
            >
              <Link href={link.href} className="flex flex-col items-center gap-1">
                <Icon className="h-4 w-4" />
                <span className={`text-[10px] leading-none ${isActive ? "font-semibold" : "font-medium text-muted-foreground"}`}>{link.mobileLabel}</span>
              </Link>
            </Button>
          )
        })}
      </nav>
    </header>
  )
}
