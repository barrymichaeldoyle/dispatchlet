import { createFileRoute } from '@tanstack/react-router'
import { Contact, LegalPage, legalHead } from '../components/legal-page'

export const Route = createFileRoute('/terms')({
  component: Terms,
  head: () =>
    legalHead(
      'Terms of use',
      'The terms for using dispatchlet.com and the Dispatchlet app.',
      '/terms',
    ),
})

function Terms() {
  return (
    <LegalPage title="Terms of use" updated="11 Dec 2026">
      <p>
        Dispatchlet is run by Barry Michael Doyle, an individual based in South Africa. These terms
        apply when you use dispatchlet.com or the Dispatchlet app. If you do not agree with them, do
        not use the site or the app.
      </p>
      <h2>Your account</h2>
      <p>
        You sign in with a Buffer account, and Buffer’s own terms still apply to everything in it.
        Only connect a Buffer account and channels you are allowed to post to. You can disconnect
        Buffer or delete your Dispatchlet account at any time in settings.
      </p>

      <h2>Posts it writes</h2>
      <p>
        Dispatchlet uses AI to find stories and write posts. AI can get facts wrong, misread a
        source or miss context, so check posts before they go out, or choose drafts or approval if
        you want to see every one first. You are responsible for what is published from your
        accounts, including posts Dispatchlet scheduled for you.
      </p>
      <p>The posts are yours. Dispatchlet claims no rights in them.</p>
      <p>
        Do not use Dispatchlet for spam, to mislead people, to impersonate anyone, to infringe
        someone else’s rights, or for anything that breaks the rules of the networks you post to.
      </p>

      <h2>Other tools</h2>
      <p>
        You can connect other tools with API tokens, webhooks, run URLs or an assistant. Anything a
        connected tool does with your account counts as done by you. Keep tokens and run URLs
        secret, and remove them in settings if one leaks.
      </p>

      <h2>Free runs, paid plans and limits</h2>
      <p>
        Each account gets 10 free runs and 3 dry runs, paid for by Dispatchlet. After that you can
        add your own Anthropic API key, and runs use your key and are billed to you by Anthropic.
      </p>
      <p>
        The paid plan gives 60 runs and 10 dry runs a month on Dispatchlet’s key, for $12 a month or
        $120 a year. Unused runs do not carry over; on the yearly plan they renew each month. It
        renews until you cancel, which you can do at any time in settings; it then lasts to the end
        of the period you paid for. You will not be charged unless you choose the plan, and you see
        the price first.
      </p>
      <p>
        Paddle.com sells the plan as merchant of record: it takes the payment, adds any sales tax,
        issues the receipt and handles refunds, under its own buyer terms. Deleting your account
        cancels the plan straight away.
      </p>
      <p>
        Buffer limits how often any app can call it, and that limit is shared by everyone using
        Dispatchlet. So runs can be daily or weekly, and a run may be delayed, or skipped if a daily
        spending limit is reached. The free allowance and these limits may change. If they do, it
        will not take away runs you have already been given.
      </p>

      <h2>Invites and thanks runs</h2>
      <p>
        You can invite people with your own link from settings. Someone who signs up through it,
        whose account is new and who has never had the paid plan, gets their first month free: the
        monthly plan costs nothing for its first month, or the yearly plan costs $12 less in its
        first year. Paddle still takes their card, and the plan renews at the normal price unless
        they cancel before then.
      </p>
      <p>
        When someone you invited has paid for a month of the plan (a monthly plan that has renewed,
        or a yearly plan still running a month after it started), you earn a free month, or two if
        they chose the yearly plan. You can earn up to 12 months in any 12 months. If you are on the
        paid plan, your next renewal moves later by those months and you are not charged for them.
        If you are not, you get the plan’s runs for each month, which do not expire, and headline
        cards on your posts for that time. Free months have no cash value.
      </p>
      <p>
        Inviting yourself, or making accounts to earn months, does not count. Dispatchlet may
        withhold or take back months earned that way, and may change or end the invite offer at any
        time. A change or end does not take away months you have already earned, or the free month
        of anyone who joined through your link before then.
      </p>
      <p>
        Dispatchlet may also give runs as thanks for feedback, for example when an idea you sent is
        built. These are a gift, not something you can claim. Like earned runs, they are used after
        your free or plan runs and do not expire.
      </p>

      <h2>The example on the home page</h2>
      <p>
        The example run is made up to show how Dispatchlet works. Its account, stories and posts are
        illustrations. Real runs depend on your sources and settings, and will differ.
      </p>

      <h2>Using the site and app</h2>
      <p>
        Do not try to break, overload or get around the protections or limits on the site or app, or
        use them for anything unlawful. An account that does may be paused or closed.
      </p>
      <p>
        Dispatchlet started as an entry to Buffer Commit, Buffer’s API hackathon. It may change,
        pause or close. If it closes, you will be told by email first and your data will be deleted.
      </p>

      <h2>Buffer</h2>
      <p>
        Dispatchlet is built with the Buffer API. It is not made, endorsed or supported by Buffer.
        Buffer is a trademark of Buffer Inc.
      </p>

      <h2>Source code</h2>
      <p>
        The source code is public under the{' '}
        <a href="https://github.com/barrymichaeldoyle/dispatchlet/blob/main/LICENSE">
          Elastic License 2.0
        </a>
        . That licence covers the code. These terms cover the hosted site.
      </p>

      <h2>No warranty</h2>
      <p>
        The site and app are provided as is, without any promise that they will be available, free
        of errors, or that every run will find or post something. As far as the law allows,
        Dispatchlet is not liable for any indirect or consequential loss from using it. Nothing in
        these terms removes rights you have under consumer protection law where you live.
      </p>

      <h2>Law</h2>
      <p>These terms are governed by the law of South Africa.</p>

      <h2>Changes and contact</h2>
      <p>
        When these terms change, the date at the top changes. Questions go to <Contact />.
      </p>
    </LegalPage>
  )
}
