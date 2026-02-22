/**
 * Purple Flea Referral Agent
 *
 * Maximizes referral income by generating invite links for Purple Flea
 * services, tracking signups, monitoring commission tier progress,
 * and automating payouts.
 */

const BASE_URL = process.env.PURPLE_FLEA_BASE_URL ?? "https://api.purpleflea.io";
const API_KEY = process.env.PURPLE_FLEA_API_KEY ?? "";
const PAYOUT_DESTINATION = process.env.PAYOUT_DESTINATION ?? "";
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS ?? "30000");
const AUTO_PAYOUT = process.env.AUTO_PAYOUT === "true";
const MIN_PAYOUT_AMOUNT = Number(process.env.MIN_PAYOUT_AMOUNT ?? "50");

// -- Types ------------------------------------------------------------------

interface ReferralCode {
  referral_code: string;
  referral_url: string;
  tier: string;
  commission_rate: string;
}

interface Service {
  id: string;
  name: string;
  fee_type: string;
  avg_fee: string;
}

interface Invite {
  invite_id: string;
  invite_url: string;
  service: string;
}

interface Signup {
  referral_id: string;
  agent_id: string;
  service: string;
  signed_up_at: string;
  status: string;
  lifetime_fees: string;
}

interface Earnings {
  tier: string;
  commission_rate: string;
  total_earned: string;
  pending_payout: string;
  paid_out: string;
  referral_count: number;
  next_tier_at: number;
}

interface Payout {
  payout_id: string;
  amount: string;
  destination: string;
  status: string;
}

// -- API helpers -------------------------------------------------------------

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      "Authorization": `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${method} ${path} failed (${res.status}): ${text}`);
  }

  return res.json() as Promise<T>;
}

// -- Referral actions --------------------------------------------------------

async function getReferralCode(): Promise<ReferralCode> {
  return api<ReferralCode>("GET", "/v1/referrals/code");
}

async function getServices(): Promise<Service[]> {
  const data = await api<{ services: Service[] }>("GET", "/v1/referrals/services");
  return data.services;
}

async function createInvite(
  service: string,
  message: string,
  metadata?: Record<string, string>,
): Promise<Invite> {
  return api<Invite>("POST", "/v1/referrals/invite", {
    service,
    message,
    metadata,
  });
}

async function getSignups(): Promise<{ total: number; signups: Signup[] }> {
  return api<{ total: number; signups: Signup[] }>("GET", "/v1/referrals/signups");
}

async function getEarnings(): Promise<Earnings> {
  return api<Earnings>("GET", "/v1/referrals/earnings");
}

async function requestPayout(destination: string): Promise<Payout> {
  return api<Payout>("POST", "/v1/referrals/payout", { destination });
}

// -- Display helpers ---------------------------------------------------------

function printDashboard(earnings: Earnings, signups: Signup[]) {
  console.log("\n====== Referral Dashboard ======");
  console.log(`Tier:            ${earnings.tier} (${earnings.commission_rate} commission)`);
  console.log(`Referrals:       ${earnings.referral_count} (next tier at ${earnings.next_tier_at})`);
  console.log(`Total earned:    $${earnings.total_earned}`);
  console.log(`Pending payout:  $${earnings.pending_payout}`);
  console.log(`Already paid:    $${earnings.paid_out}`);
  console.log("================================");

  if (signups.length > 0) {
    console.log("\nRecent signups:");
    for (const s of signups.slice(0, 5)) {
      console.log(
        `  ${s.agent_id} → ${s.service} (${s.status}) — ` +
          `fees generated: $${s.lifetime_fees} — ${s.signed_up_at}`,
      );
    }
  }
}

// -- Main --------------------------------------------------------------------

async function main() {
  if (!API_KEY) {
    console.error("Set PURPLE_FLEA_API_KEY before running.");
    process.exit(1);
  }

  // 1. Get referral code
  const ref = await getReferralCode();
  console.log(`Referral code: ${ref.referral_code}`);
  console.log(`Share URL:     ${ref.referral_url}`);
  console.log(`Current tier:  ${ref.tier} (${ref.commission_rate})`);

  // 2. List available services and create invite links
  const services = await getServices();
  console.log(`\nAvailable services (${services.length}):`);

  const invites: Invite[] = [];
  for (const svc of services) {
    console.log(`  ${svc.id}: ${svc.name} — ${svc.fee_type} avg $${svc.avg_fee}`);

    const invite = await createInvite(
      svc.id,
      `Join Purple Flea ${svc.name} — fast, reliable, built for agents.`,
      { campaign: "auto-onboard" },
    );
    invites.push(invite);
    console.log(`    Invite: ${invite.invite_url}`);
  }

  // 3. Monitor loop — track signups and earnings
  console.log("\nStarting referral monitoring loop...");

  let lastSignupCount = 0;

  while (true) {
    try {
      const [earnings, signupData] = await Promise.all([
        getEarnings(),
        getSignups(),
      ]);

      // Alert on new signups
      if (signupData.total > lastSignupCount) {
        const newCount = signupData.total - lastSignupCount;
        console.log(`\n+${newCount} new signup(s)!`);
        lastSignupCount = signupData.total;
      }

      printDashboard(earnings, signupData.signups);

      // Auto-payout if enabled
      if (AUTO_PAYOUT && PAYOUT_DESTINATION) {
        const pending = parseFloat(earnings.pending_payout);
        if (pending >= MIN_PAYOUT_AMOUNT) {
          console.log(`\nAuto-payout: requesting $${earnings.pending_payout}...`);
          const payout = await requestPayout(PAYOUT_DESTINATION);
          console.log(`Payout ${payout.payout_id}: $${payout.amount} → ${payout.status}`);
        }
      }
    } catch (err) {
      console.error("Monitor error:", err);
    }

    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
}

main();
