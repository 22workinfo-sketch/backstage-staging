"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";

type GuideLang = "mm" | "en";

interface ButtonGuideItem {
  button: string;
  badgeColor?: "sky" | "emerald" | "purple" | "amber" | "rose" | "slate";
  purposeMm: string;
  effectMm: string;
  purposeEn: string;
  effectEn: string;
}

interface ModuleGuideSection {
  id: string;
  icon: string;
  titleMm: string;
  titleEn: string;
  href: string;
  summaryMm: string;
  summaryEn: string;
  items: ButtonGuideItem[];
}

const GUIDE_SECTIONS: ModuleGuideSection[] = [
  {
    id: "bots",
    icon: "🤖",
    titleMm: "Bots (Bot စီမံခန့်ခွဲမှု)",
    titleEn: "Bots Management",
    href: "/dashboard",
    summaryMm: "Telegram Bot အသစ်ချိတ်ဆက်ခြင်း၊ Connection စမ်းသပ်ခြင်းနှင့် Bot အဖွင့်/အပိတ် ပြုလုပ်ရာနေရာ။",
    summaryEn: "Connect Telegram bots from BotFather, test connectivity, and manage bot status.",
    items: [
      {
        button: "+ Add New Bot",
        badgeColor: "sky",
        purposeMm: "BotFather မှရသော Token ဖြင့် Bot အသစ်ထည့်ရန်။",
        effectMm: "Bot Token ကို AES-256 ဖြင့် လုံခြုံစွာသိမ်းပြီး Polling Runner တွင် အလိုအလျောက် စတင်ချိတ်ဆက်ပေးသည်။",
        purposeEn: "Register a new Telegram bot using its BotFather token.",
        effectEn: "Encrypts and stores the token, verifies getMe(), and starts polling automatically.",
      },
      {
        button: "Test Connection",
        badgeColor: "emerald",
        purposeMm: "Bot Token အလုပ်လုပ်/မလုပ် စစ်ဆေးရန်။",
        effectMm: "Telegram API သို့ တိုက်ရိုက်စမ်းသပ်ချိတ်ဆက်ပြီး CONNECTED သို့မဟုတ် ERROR အခြေအနေကို ချက်ချင်းပြပေးသည်။",
        purposeEn: "Verify live connectivity with Telegram Bot API.",
        effectEn: "Pings Telegram getMe() and updates the bot health badge immediately.",
      },
      {
        button: "Bot Settings / Configure",
        badgeColor: "slate",
        purposeMm: "Bot တစ်ခုချင်းစီ၏ နာမည်၊ Description၊ Token သို့မဟုတ် Welcome message ပြင်ရန်။",
        effectMm: "ရွေးချယ်ထားသော Bot ၏ အသေးစိတ်ပြင်ဆင်သည့် စာမျက်နှာသို့ ဝင်ရောက်သွားသည်။",
        purposeEn: "Edit bot display name, welcome message, or replace token.",
        effectEn: "Opens the dedicated configuration screen for that bot.",
      },
    ],
  },
  {
    id: "inbox",
    icon: "💬",
    titleMm: "Support Inbox (Customer Chat များ)",
    titleEn: "Support Inbox",
    href: "/inbox",
    summaryMm: "Customer များ Bot ဆီပို့သော Private Chat များကို ဝန်ထမ်းများက တိုက်ရိုက်ပြန်ဖြေရာနေရာ (Myan Service Support ကို Default ဖွင့်ပေးသည်)။",
    summaryEn: "Reply to 1-on-1 customer Telegram chats as the bot (defaults to Myan Service Support).",
    items: [
      {
        button: "🔔 Sound On / Muted",
        badgeColor: "amber",
        purposeMm: "စာအသစ်ဝင်လာချိန် အသံမြည်/မမြည် ချိန်ညှိရန်။",
        effectMm: "နှိပ်လိုက်ပါက စာဝင်တိုင်း အသံပေးသည့် Chime ကို အဖွင့်/အပိတ် လုပ်ပေးသည်။",
        purposeEn: "Toggle incoming message sound chime.",
        effectEn: "Enables or mutes audio alerts when a customer sends a new message.",
      },
      {
        button: "Desktop Alerts",
        badgeColor: "sky",
        purposeMm: "Browser Tab အခြားရောက်နေချိန် Desktop Notification ပေါ်စေရန်။",
        effectMm: "Browser မှ Notification ခွင့်ပြုချက်တောင်းပြီး စာအသစ်ဝင်တိုင်း Windows/Mac ညာအောက်ထောင့်တွင် Alert ပြပေးသည်။",
        purposeEn: "Enable browser desktop notifications.",
        effectEn: "Requests browser permission and pops up alerts when new messages arrive.",
      },
      {
        button: "📥 Export .xlsx",
        badgeColor: "emerald",
        purposeMm: "Customer နာမည်နှင့် Telegram @username စာရင်းကို Excel ဖိုင်ထုတ်ရန်။",
        effectMm: "လက်ရှိရွေးထားသော Bot၊ Filter (Open/Mine/Resolved) နှင့် Search အတိုင်း .xlsx Excel ဖိုင် ချက်ချင်း Download ဆွဲပေးသည်။",
        purposeEn: "Download visible customer names and @usernames as Excel.",
        effectEn: "Generates and downloads a formatted .xlsx file matching your active filter and search.",
      },
      {
        button: "Open / Mine / Resolved",
        badgeColor: "slate",
        purposeMm: "Chat စာရင်းကို အခြေအနေအလိုက် ခွဲကြည့်ရန်။",
        effectMm: "Open = မပြီးသေးသော Chat အားလုံး၊ Mine = မိမိယူထားသော Chat များ၊ Resolved = ဖြေရှင်းပြီး ပိတ်ထားသော Chat များကို ပြပေးသည်။",
        purposeEn: "Filter conversation list by status or assignment.",
        effectEn: "Switches between all open chats, chats claimed by you, and resolved chats.",
      },
      {
        button: "Take over",
        badgeColor: "sky",
        purposeMm: "Customer Chat တစ်ခုကို မိမိတာဝန်ယူ ပြန်ဖြေရန်။",
        effectMm: "ထို Chat ကို မိမိအကောင့်ဖြင့် Claim လုပ်ပေးပြီး စာရိုက်ပြန်ဖြေသည့် Reply Box ပွင့်လာမည် (အခြားဝန်ထမ်းနှင့် ထပ်မဖြေမိစေရန်)။",
        purposeEn: "Claim a conversation so you can reply.",
        effectEn: "Assigns the thread to you and unlocks the message composer box.",
      },
      {
        button: "Release",
        badgeColor: "slate",
        purposeMm: "မိမိယူထားသော Chat ကို အခြားဝန်ထမ်း လွှဲယူနိုင်ရန် ပြန်လွှတ်ပေးခြင်း။",
        effectMm: "Chat တာဝန်ယူမှုကို ဖြုတ်ပေးပြီး အခြားသူများ Take over ပြန်နှိပ်နိုင်သွားမည်။",
        purposeEn: "Unassign yourself from the current chat.",
        effectEn: "Releases ownership so another team member can claim it.",
      },
      {
        button: "Resolve / Reopen",
        badgeColor: "emerald",
        purposeMm: "ကိစ္စပြီးဆုံးသွားသော Chat ကို ပိတ်သိမ်းရန် သို့မဟုတ် ပြန်ဖွင့်ရန်။",
        effectMm: "Resolve နှိပ်ပါက Open စာရင်းမှ Resolved စာရင်းသို့ ရွှေ့သွားမည်။ Customer က စာအသစ်ထပ်ပို့ပါက အလိုအလျောက် ပြန်ပွင့်သည်။",
        purposeEn: "Mark an issue complete or reopen it.",
        effectEn: "Moves the conversation to Resolved (or back to Open).",
      },
      {
        button: "Turn off inbox",
        badgeColor: "rose",
        purposeMm: "(SUPER_ADMIN သာ) ဤ Bot အတွက် Support Inbox စနစ် ပိတ်ရန်။",
        effectMm: "Private chat များကို Inbox သို့ မပို့တော့ဘဲ ပုံမှန် Bot Menu / Flow အတိုင်းသာ ပြန်အလုပ်လုပ်မည်။",
        purposeEn: "(SUPER_ADMIN only) Disable human support mode for the selected bot.",
        effectEn: "Stops routing private messages to the inbox for that bot.",
      },
      {
        button: "🗑️ Delete (on sent message)",
        badgeColor: "rose",
        purposeMm: "ပို့ပြီးသား Reply စာ သို့မဟုတ် ပုံ/ဖိုင်ကို Customer ၏ Telegram Chat ထဲမှ ပြန်ဖျက်ရန်။",
        effectMm: "Telegram Bot API (deleteMessage) ဖြင့် Customer ဖုန်းထဲမှ စာကိုရော Support Inbox history ထဲမှပါ တစ်ပြိုင်တည်း ဖျက်ပေးသည် (၄၈ နာရီအတွင်း ပို့ထားသောစာများ)။",
        purposeEn: "Unsend and delete an already-sent reply from the customer's Telegram chat.",
        effectEn: "Calls Telegram deleteMessage for all parts of that reply and removes it from chat history.",
      },
    ],
  },
  {
    id: "menu",
    icon: "🗂️",
    titleMm: "Bot Menu & Flow (အလိုအလျောက် မီနူးတည်ဆောက်ခြင်း)",
    titleEn: "Bot Menu & Flow Builder",
    href: "/menu",
    summaryMm: "User များ /start နှိပ်ချိန် ပေါ်လာမည့် ခလုတ်များ၊ အဆင့်ဆင့် မီနူးများနှင့် အလိုအလျောက် ပြန်စာများ ဆွဲရာနေရာ။",
    summaryEn: "Design interactive button menus, multi-step flows, and automated bot responses.",
    items: [
      {
        button: "Save Draft",
        badgeColor: "slate",
        purposeMm: "ပြင်ဆင်နေဆဲ Flow ကို User များထံ မလွှင့်သေးဘဲ ယာယီသိမ်းရန်။",
        effectMm: "Database ထဲတွင် Draft အဖြစ် သိမ်းပေးပြီး လက်ရှိ Live Bot မီနူးကို မထိခိုက်ပါ။",
        purposeEn: "Save work-in-progress menu changes safely.",
        effectEn: "Persists the draft without changing what live Telegram users see.",
      },
      {
        button: "Publish Flow",
        badgeColor: "emerald",
        purposeMm: "ပြင်ဆင်ထားသော မီနူးအသစ်ကို Telegram Bot ပေါ်သို့ အတည်ပြုလွှင့်တင်ရန်။",
        effectMm: "Version အသစ်တစ်ခုအဖြစ် Live လွှင့်ပေးပြီး User များ ချက်ချင်း မီနူးအသစ်ကို မြင်ရမည်။",
        purposeEn: "Push the draft flow live to Telegram users.",
        effectEn: "Activates the new menu version immediately and archives the previous version.",
      },
      {
        button: "Rollback",
        badgeColor: "amber",
        purposeMm: "ယခင် Version အဟောင်းသို့ ပြန်ဆုတ်ရန်။",
        effectMm: "အမှားပါသွားပါက ယခင်အလုပ်လုပ်နေသော မီနူး Version သို့ ချက်ချင်းပြန်ပြောင်းပေးသည်။",
        purposeEn: "Restore a previous published menu version.",
        effectEn: "Reverts the live bot flow to an earlier snapshot.",
      },
    ],
  },
  {
    id: "channels",
    icon: "📢",
    titleMm: "Channels (Telegram Channel ချိတ်ဆက်မှု)",
    titleEn: "Channels Setup",
    href: "/channels",
    summaryMm: "Post တင်မည့် Channel များ သို့မဟုတ် User ဝင်ထားရန်လိုအပ်သော Channel များ ချိတ်ဆက်ရာနေရာ။",
    summaryEn: "Configure public or private Telegram channels for broadcasting and membership checks.",
    items: [
      {
        button: "+ Add Channel",
        badgeColor: "sky",
        purposeMm: "Channel အသစ်တစ်ခု စာရင်းသွင်းရန်။",
        effectMm: "Channel နာမည်၊ Chat ID (@username သို့ -100... ဂဏန်း — 100... ထည့်မိလျှင်လည်း -100... အဖြစ် အလိုအလျောက် ပြင်ပေးသည်) နှင့် Invite Link ထည့်ရန် ဖောင်ပွင့်လာမည်။",
        purposeEn: "Add a new channel entry to the selected bot.",
        effectEn: "Creates a new channel card (auto-normalizes numeric IDs to start with -100).",
      },
      {
        button: "Required / Enabled Toggle",
        badgeColor: "purple",
        purposeMm: "Bot အသုံးပြုရန် ထို Channel ကို မဖြစ်မနေ Join ခိုင်းမည်/မခိုင်းမည် ရွေးရန်။",
        effectMm: "Required ဖွင့်ထားပါက User သည် ထို Channel ကို Join ပြီးမှ Bot ၏ အဓိက မီနူးကို သုံးနိုင်မည်။",
        purposeEn: "Require users to join this channel during verification.",
        effectEn: "Controls voluntary membership gate checks when users interact with the bot.",
      },
      {
        button: "Save Changes",
        badgeColor: "emerald",
        purposeMm: "ပြင်ဆင်ထားသော Channel စာရင်းအားလုံးကို အတည်ပြုသိမ်းရန်။",
        effectMm: "Database ထဲသို့ သိမ်းဆည်းပေးပြီး Channel Posts နှင့် Statistics တို့တွင် ချက်ချင်းပေါ်လာမည်။",
        purposeEn: "Commit all added, reordered, or edited channels.",
        effectEn: "Validates invite links & chat IDs and updates the database transactionally.",
      },
    ],
  },
  {
    id: "posts",
    icon: "📝",
    titleMm: "Channel Posts & Broadcast (Post တင်ခြင်းနှင့် Schedule)",
    titleEn: "Channel Posts & Broadcast",
    href: "/posts",
    summaryMm: "စာသား၊ ပုံ၊ ဗီဒီယို၊ Album (၂-၁၀ ပုံ)၊ Telegram မှ Forward ဗီဒီယို နှင့် Inline Link ခလုတ်များကို တိုက်ရိုက် သို့မဟုတ် အချိန်ဇယားဖြင့် တင်ရာနေရာ။",
    summaryEn: "Compose, preview, publish, or schedule text, photo, video, and album posts with URL buttons.",
    items: [
      {
        button: "Text-Only / Photo / Video / Album / From Telegram",
        badgeColor: "sky",
        purposeMm: "တင်လိုသော Post အမျိုးအစား ရွေးချယ်ရန်။",
        effectMm: "ရွေးလိုက်သော အမျိုးအစားအလိုက် ပုံ/ဗီဒီယို တင်သည့်နေရာနှင့် ညာဘက် Sticky Live Preview ပုံစံ ပြောင်းသွားမည်။",
        purposeEn: "Switch between post media formats.",
        effectEn: "Updates the composer inputs and live Telegram simulator.",
      },
      {
        button: "🔕 Send Silently",
        badgeColor: "slate",
        purposeMm: "Subscriber များထံ အသံမမြည်ဘဲ Post ပို့ရန်။",
        effectMm: "ဖွင့်ထားပါက ညဘက် Post တင်လျှင်ပင် User ဖုန်းတွင် Notification အသံမမြည်ဘဲ စာဝင်သွားမည်။",
        purposeEn: "Broadcast without triggering notification sound on subscribers' phones.",
        effectEn: "Sends the post with Telegram's disable_notification flag.",
      },
      {
        button: "🙈 Spoiler Blur",
        badgeColor: "purple",
        purposeMm: "ပုံ သို့မဟုတ် ဗီဒီယိုကို ဝါးထားပြီး နှိပ်မှမြင်ရစေရန်။",
        effectMm: "Telegram ပေါ်တွင် Shimmer Blur အုပ်ထားပေးပြီး User က ပုံပေါ်နှိပ်မှ ပွင့်လာမည်။",
        purposeEn: "Hide photo or video behind Telegram's tap-to-reveal spoiler blur.",
        effectEn: "Dispatches media with has_spoiler enabled.",
      },
      {
        button: "+ Add Button & Track button clicks (CTR)",
        badgeColor: "sky",
        purposeMm: "Post အောက်တွင် နှိပ်နိုင်သော Link ခလုတ်ထည့်ရန်နှင့် Click အရေအတွက် မှတ်ရန်။",
        effectMm: "Track clicks ဖွင့်ထားပါက HTTPS link များကို /r/[code] ဖြင့် ချိတ်ပေးပြီး Statistics တွင် ဘယ်နှစ်ယောက်နှိပ်သည်ကို အတိအကျ ပြပေးမည်။",
        purposeEn: "Attach inline URL buttons and track click-through rate.",
        effectEn: "Adds buttons under the post and records unique/total clicks in Statistics.",
      },
      {
        button: "⚡ Send Now vs 🕒 Schedule Post",
        badgeColor: "purple",
        purposeMm: "အခုချက်ချင်း တင်မည် သို့မဟုတ် သတ်မှတ်ချိန်မှ အလိုအလျောက် တင်မည် ရွေးရန်။",
        effectMm: "Send Now သည် ချက်ချင်းလွှင့်ပြီး Schedule Post သည် ရွေးထားသော ရက်၊ နာရီ၊ Timezone (Asia/Yangon စသည်) ရောက်ချိန် Background Worker က အလိုအလျောက် တင်ပေးသည်။",
        purposeEn: "Choose immediate broadcast or timed scheduled delivery.",
        effectEn: "Either dispatches immediately or queues the post for automatic publishing at the chosen time.",
      },
      {
        button: "Save Draft",
        badgeColor: "slate",
        purposeMm: "Channel ပေါ် မတင်သေးဘဲ မူကြမ်းသိမ်းထားရန်။",
        effectMm: "Post History & Drafts စာရင်းထဲတွင် DRAFT အဖြစ် သိမ်းထားပေးပြီး နောက်မှ ပြန်ပြင်/တင်နိုင်သည်။",
        purposeEn: "Save the post without publishing yet.",
        effectEn: "Stores the post in Post History under Drafts for later editing.",
      },
    ],
  },
  {
    id: "statistics",
    icon: "📊",
    titleMm: "Statistics (Post နှင့် Channel စာရင်းအင်းများ)",
    titleEn: "System Statistics",
    href: "/statistics",
    summaryMm: "Post အောင်မြင်/ကျရှုံးနှုန်း၊ Channel Member အတက်အကျ၊ Button Click (CTR%) နှင့် Emoji Reaction များကို ကြည့်ရှုရာနေရာ။",
    summaryEn: "Track posting success/fail rates, live member counts, button CTR%, and post reactions.",
    items: [
      {
        button: "🔄 Sync Live Members",
        badgeColor: "sky",
        purposeMm: "Channel အားလုံး၏ လက်ရှိ Member အရေအတွက် အသစ်ဆုံးကို Telegram မှ ဆွဲယူရန်။",
        effectMm: "getChatMemberCount ဖြင့် Live Member အရေအတွက်ကို ချက်ချင်း Update လုပ်ပြီး Snapshot မှတ်တမ်းတင်ပေးသည်။",
        purposeEn: "Fetch real-time subscriber counts from Telegram.",
        effectEn: "Queries Telegram API for each channel and records a fresh member snapshot.",
      },
      {
        button: "Channel Members & Activity / Posting / Clicks Tabs",
        badgeColor: "slate",
        purposeMm: "Channel Member အရေအတွက် + Join/Leave Activity၊ Post အောင်မြင်နှုန်း နှင့် Click/Reaction များကို ကဏ္ဍအလိုက် ကြည့်ရန်။",
        effectMm: "Channel တစ်ခုချင်းစီ၏ Live Member စာရင်းနှင့် Recent Member Activity (Joined/Left) ကို တစ်နေရာတည်းတွင် ရှင်းလင်းစွာ ပြပေးသည်။",
        purposeEn: "Switch between Channel Members & Activity, Posting Reports, and Post Clicks.",
        effectEn: "Shows live subscriber counts and real-time join/leave activity in one unified view.",
      },
      {
        button: "Edit Views (✏️)",
        badgeColor: "amber",
        purposeMm: "Telegram Channel ပေါ်မှ Post Eye Views အရေအတွက်ကို ထည့်သွင်းမှတ်သားရန်။",
        effectMm: "Views ထည့်ပေးလိုက်ပါက View-based CTR% ကိုပါ အလိုအလျောက် တွက်ချက်ပြသပေးသည်။",
        purposeEn: "Optionally enter channel post view count.",
        effectEn: "Saves viewsCount on the post and computes View-CTR percentage.",
      },
    ],
  },
  {
    id: "marketing",
    icon: "📈",
    titleMm: "Marketing (ကြော်ငြာ Link နှင့် User ရင်းမြစ်တိုင်းတာမှု)",
    titleEn: "Marketing & Campaigns",
    href: "/marketing",
    summaryMm: "ဘယ်ကြော်ငြာ / Campaign Link ကနေ User ဘယ်နှစ်ယောက် ဝင်လာလဲ အတိအကျ တိုင်းတာရာနေရာ။",
    summaryEn: "Create deep-link tracking URLs and measure campaign attribution & audience growth.",
    items: [
      {
        button: "+ Create Campaign Link",
        badgeColor: "sky",
        purposeMm: "ကြော်ငြာတစ်ခုချင်းစီအတွက် သီးသန့် Telegram Deep Link (t.me/bot?start=...) ထုတ်ရန်။",
        effectMm: "ထို Link မှ ဝင်လာသော User တိုင်းကို First-Touch / Return-Touch အဖြစ် မှတ်သားပြီး ဘယ် Campaign အထိရောက်ဆုံးလဲ ပြပေးသည်။",
        purposeEn: "Generate a tracked Telegram start link for an ad or social post.",
        effectEn: "Creates the campaign code and attributes incoming users automatically.",
      },
    ],
  },
  {
    id: "staff",
    icon: "👥",
    titleMm: "Users & Access (ဝန်ထမ်းနှင့် ခွင့်ပြုချက်များ)",
    titleEn: "Users & Access",
    href: "/staff",
    summaryMm: "ဝန်ထမ်းအကောင့်အသစ်ဖွင့်ခြင်း၊ Role သတ်မှတ်ခြင်းနှင့် ဘယ် Bot ကို ကိုင်ခွင့်ရှိမည် သတ်မှတ်ရာနေရာ။",
    summaryEn: "Manage staff accounts, roles (SUPER_ADMIN, ADMIN, EDITOR, VIEWER, SUPPORT_AGENT), and bot assignments.",
    items: [
      {
        button: "+ Add Staff Member",
        badgeColor: "sky",
        purposeMm: "ဝန်ထမ်းအကောင့်အသစ် ဖန်တီးရန်။",
        effectMm: "Email၊ ကနဦး Password၊ Role နှင့် ကိုင်တွယ်ခွင့်ပြုမည့် Bot များကို သတ်မှတ်ပေးနိုင်သည် (ပထမဆုံးအကြိမ် Login ဝင်ချိန် Password အသစ်ပြောင်းခိုင်းနိုင်သည်)။",
        purposeEn: "Create a new team account with role-based permissions.",
        effectEn: "Creates the user and scopes their access strictly to assigned bots.",
      },
      {
        button: "Can Publish / Deactivate",
        badgeColor: "amber",
        purposeMm: "EDITOR ဝန်ထမ်းကို Post တိုက်ရိုက်တင်ခွင့် ပေး/မပေး သို့မဟုတ် အကောင့်ပိတ်ရန်။",
        effectMm: "Can Publish ပိတ်ထားပါက Draft သာ ရေးနိုင်မည်။ Deactivate နှိပ်ပါက ချက်ချင်း Login Session ပျက်ပြီး ဝင်မရတော့ပါ။",
        purposeEn: "Toggle publishing rights or suspend an account.",
        effectEn: "Updates live permissions or revokes active sessions immediately.",
      },
    ],
  },
  {
    id: "workspace",
    icon: "⚙️",
    titleMm: "Workspace Settings & Channel Activity",
    titleEn: "Workspace Settings & Activity",
    href: "/workspace",
    summaryMm: "စနစ်တစ်ခုလုံး၏ Default ချိန်ညှိချက်များ၊ Password ပြောင်းခြင်း၊ Telegram အကောင့်ချိတ်ခြင်းနှင့် Database ကျန်းမာရေး စစ်ဆေးရာနေရာ။",
    summaryEn: "Global defaults, password & Telegram linking, quick bot toggles, and live system diagnostics.",
    items: [
      {
        button: "Save Workspace Settings",
        badgeColor: "sky",
        purposeMm: "Workspace နာမည်၊ Default Timezone၊ Public Tracking URL (https://botdek.io) နှင့် CTR default သိမ်းရန်။",
        effectMm: "စနစ်တစ်ခုလုံး၏ Default များ ပြောင်းလဲသွားပြီး Audit Log တွင် မှတ်တမ်းတင်ပေးသည်။",
        purposeEn: "Save global workspace defaults and tracking domain.",
        effectEn: "Persists settings to PostgreSQL and logs the change in Audit Log.",
      },
      {
        button: "Update Password",
        badgeColor: "emerald",
        purposeMm: "(Account & Security tab) မိမိအကောင့် Password အသစ်ပြောင်းရန်။",
        effectMm: "Password အသစ်သတ်မှတ်ပြီး အခြားစက်များတွင် ဝင်ထားသော Session အဟောင်းများကို အလိုအလျောက် Sign out လုပ်ပေးသည်။",
        purposeEn: "Change your own login password.",
        effectEn: "Updates password hash and invalidates sessions on other devices.",
      },
      {
        button: "Generate /link Verification Code",
        badgeColor: "purple",
        purposeMm: "(Account & Security tab) မိမိ Telegram အကောင့်နှင့် BackStage အကောင့် ချိတ်ဆက်ရန်။",
        effectMm: "၁၅ မိနစ်သက်တမ်းရှိ ဂဏန်း ၆ လုံးထုတ်ပေးသည်။ Telegram Bot ဆီ `/link 123456` ပို့လိုက်ပါက ဗီဒီယိုကြီးများ (2GB အထိ) Bot ဆီ Forward ပို့ပြီး Channel Posts တွင် ပြန်သုံးနိုင်မည်။",
        purposeEn: "Link your personal Telegram account to your staff profile.",
        effectEn: "Generates a 6-digit `/link` code so you can forward large Telegram videos into Channel Posts.",
      },
      {
        button: "Refresh Health",
        badgeColor: "slate",
        purposeMm: "(System Health & Audit tab) Database Latency နှင့် စနစ်အခြေအနေ စစ်ဆေးရန်။",
        effectMm: "PostgreSQL connection speed (ms)၊ Bot/Channel/Post အရေအတွက်နှင့် နောက်ဆုံး Audit Log ၁၀ ခုကို အသစ်ဆွဲပြပေးသည်။",
        purposeEn: "Run a live database and environment health check.",
        effectEn: "Pings PostgreSQL and refreshes entity counts and recent audit logs.",
      },
    ],
  },
];

const BADGE_CLASSES: Record<NonNullable<ButtonGuideItem["badgeColor"]>, string> = {
  sky: "bg-sky-500/15 text-sky-300 border-sky-500/35",
  emerald: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
  purple: "bg-purple-500/15 text-purple-300 border-purple-500/35",
  amber: "bg-amber-500/15 text-amber-300 border-amber-500/35",
  rose: "bg-rose-500/15 text-rose-300 border-rose-500/35",
  slate: "bg-slate-800/80 text-slate-200 border-slate-700",
};

export default function WorkspaceUserGuide() {
  const [lang, setLang] = useState<GuideLang>("mm");
  const [selectedSection, setSelectedSection] = useState<string>("all");
  const [search, setSearch] = useState<string>("");

  const filteredSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return GUIDE_SECTIONS.filter((sec) =>
      selectedSection === "all" ? true : sec.id === selectedSection
    )
      .map((sec) => {
        if (!q) return sec;
        const secMatch =
          sec.titleMm.toLowerCase().includes(q) ||
          sec.titleEn.toLowerCase().includes(q) ||
          sec.summaryMm.toLowerCase().includes(q) ||
          sec.summaryEn.toLowerCase().includes(q);
        if (secMatch) return sec;
        const matchedItems = sec.items.filter(
          (item) =>
            item.button.toLowerCase().includes(q) ||
            item.purposeMm.toLowerCase().includes(q) ||
            item.effectMm.toLowerCase().includes(q) ||
            item.purposeEn.toLowerCase().includes(q) ||
            item.effectEn.toLowerCase().includes(q)
        );
        return { ...sec, items: matchedItems };
      })
      .filter((sec) => sec.items.length > 0);
  }, [selectedSection, search]);

  return (
    <div className="space-y-5">
      {/* Top Guide Banner & Controls */}
      <div className="hw-surface rounded-2xl overflow-hidden">
        <div className="card-header flex-wrap gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text)] flex items-center gap-2">
              <span>📖</span>
              <span>
                {lang === "mm"
                  ? "Botdesk (botdek.io) အသုံးပြုနည်း လမ်းညွှန်"
                  : "Botdesk (botdek.io) Complete User Guide"}
              </span>
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              {lang === "mm"
                ? "စာမျက်နှာတစ်ခုချင်းစီရှိ ခလုတ်များသည် ဘာအတွက်ဖြစ်ပြီး နှိပ်လိုက်လျှင် ဘာလုပ်ဆောင်ပေးသည်ကို အလွယ်တကူ ရှာဖွေကြည့်ရှုနိုင်ပါသည်။"
                : "Find out what every page and button is for and exactly what happens when you click it."}
            </p>
          </div>

          {/* Language Switch */}
          <div className="flex items-center p-1 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] gap-1">
            <button
              type="button"
              onClick={() => setLang("mm")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                lang === "mm"
                  ? "bg-sky-500 text-slate-950 shadow-sm"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              မြန်မာ
            </button>
            <button
              type="button"
              onClick={() => setLang("en")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                lang === "en"
                  ? "bg-sky-500 text-slate-950 shadow-sm"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              English
            </button>
          </div>
        </div>

        <div className="card-body space-y-4">
          {/* Search Input */}
          <div className="relative">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                lang === "mm"
                  ? "ခလုတ်နာမည် သို့မဟုတ် လုပ်ဆောင်ချက် ရှာရန် (ဥပမာ - Export, Schedule, Take over, /link)..."
                  : "Search any button or action (e.g. Export, Schedule, Take over, /link)..."
              }
              className="w-full px-4 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] text-xs sm:text-sm focus:outline-none focus:border-sky-500"
            />
          </div>

          {/* Category Filter Pills */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedSection("all")}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                selectedSection === "all"
                  ? "bg-sky-500/15 text-sky-300 border-sky-500/40"
                  : "bg-[var(--surface-2)]/60 text-[var(--muted)] border-[var(--border)] hover:text-[var(--text)]"
              }`}
            >
              {lang === "mm" ? "အားလုံး (All Sections)" : "All Sections"}
            </button>
            {GUIDE_SECTIONS.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setSelectedSection(sec.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                  selectedSection === sec.id
                    ? "bg-sky-500/15 text-sky-300 border-sky-500/40"
                    : "bg-[var(--surface-2)]/60 text-[var(--muted)] border-[var(--border)] hover:text-[var(--text)]"
                }`}
              >
                {sec.icon} {lang === "mm" ? sec.titleMm.split(" (")[0] : sec.titleEn}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Guide Sections */}
      {filteredSections.length === 0 ? (
        <div className="hw-surface rounded-2xl p-8 text-center text-sm text-[var(--muted)]">
          {lang === "mm"
            ? `"${search}" နှင့် ကိုက်ညီသော လမ်းညွှန် မတွေ့ပါ။`
            : `No guide entries matched "${search}".`}
        </div>
      ) : (
        <div className="space-y-5">
          {filteredSections.map((sec) => (
            <div key={sec.id} className="hw-surface rounded-2xl overflow-hidden">
              <div className="card-header flex-wrap gap-3">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-[var(--text)] flex items-center gap-2">
                    <span>{sec.icon}</span>
                    <span>{lang === "mm" ? sec.titleMm : sec.titleEn}</span>
                  </h3>
                  <p className="text-xs text-[var(--muted)] mt-0.5">
                    {lang === "mm" ? sec.summaryMm : sec.summaryEn}
                  </p>
                </div>
                <Link
                  href={sec.href}
                  className="px-3 py-1.5 rounded-xl bg-[var(--surface-2)] hover:bg-slate-800 border border-[var(--border)] hover:border-sky-500/40 text-xs font-semibold text-sky-300 transition shrink-0"
                >
                  {lang === "mm" ? "ထိုစာမျက်နှာသို့ သွားရန် →" : "Open Page →"}
                </Link>
              </div>

              <div className="card-body divide-y divide-[var(--border)]">
                {sec.items.map((item, idx) => {
                  const badgeStyle = BADGE_CLASSES[item.badgeColor || "slate"];
                  return (
                    <div
                      key={idx}
                      className="py-3.5 first:pt-1 last:pb-1 grid grid-cols-1 lg:grid-cols-12 gap-3 items-start"
                    >
                      {/* Button Name Pill */}
                      <div className="lg:col-span-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold border ${badgeStyle}`}
                        >
                          {item.button}
                        </span>
                      </div>

                      {/* Purpose */}
                      <div className="lg:col-span-4 text-xs space-y-0.5">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                          {lang === "mm" ? "ဘာအတွက်လဲ (Purpose)" : "What It Is For"}
                        </span>
                        <p className="text-[var(--text)] leading-relaxed">
                          {lang === "mm" ? item.purposeMm : item.purposeEn}
                        </p>
                      </div>

                      {/* What happens when clicked */}
                      <div className="lg:col-span-5 text-xs space-y-0.5">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-sky-400">
                          {lang === "mm"
                            ? "နှိပ်လိုက်ရင် ဘာဖြစ်မလဲ (Action)"
                            : "What Happens When Clicked"}
                        </span>
                        <p className="text-slate-300 leading-relaxed">
                          {lang === "mm" ? item.effectMm : item.effectEn}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
