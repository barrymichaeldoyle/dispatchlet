import { createFileRoute } from '@tanstack/react-router'
import { Contact, LegalPage, legalHead } from '../components/legal-page'

export const Route = createFileRoute('/privacy')({
  component: Privacy,
  head: () =>
    legalHead(
      'Privacy policy',
      'What Dispatchlet collects from the website and the app, why, who handles it and how long it is kept.',
      '/privacy',
    ),
})

function Privacy() {
  return (
    <LegalPage title="Privacy policy" updated="11 Dec 2026">
      <p>
        Dispatchlet is run by Barry Michael Doyle, an individual based in South Africa. This policy
        covers dispatchlet.com and the Dispatchlet app. Sign-up for the app opened on 10 November
        2026. The waiting list closed then, and it was deleted on 11 November 2026.
      </p>

      <h2>The website</h2>
      <ul>
        <li>
          A small number of analytics events, such as a page being viewed. These carry how you found
          the site, such as the campaign tags in the link you followed or the site that linked to
          you, but never your email address. Analytics sets no cookies and stores nothing on your
          device. Signed-in activity uses an opaque account identifier to understand which features
          people use, onboarding progress and return visits, including across devices. This
          identifier is not your name or email. We also record backend milestones, such as completed
          runs and subscriptions, against that identifier. Browser analytics respects Do Not Track.
          We do not record sessions, messages, prompts or post contents in analytics.
        </li>
        <li>
          Error reports, if something on the site or in the app breaks: the error message, where in
          the code it happened, the page address and your browser type. They never include your
          email address or anything you typed. Errors in your browser follow the same Do Not Track
          rule. Errors on the server are reported without the contents of your request.
        </li>
      </ul>
      <p>
        If you choose light or dark mode or a demo playback speed, that choice is saved in your
        browser and never leaves your device. If you sign in, your session is kept in your browser
        until you sign out. Unfinished automation setup answers are saved in this browser for seven
        days so you can return to them. They are scoped to your account and cleared when you create
        the automation or choose Start over.
      </p>

      <h2>The app</h2>
      <p>You sign in with your Buffer account. When you use the app, it stores:</p>
      <ul>
        <li>
          From Buffer: your Buffer user ID, the name and email address on your account, your
          organisations, and the name, picture and network of each connected channel.
        </li>
        <li>
          The access Buffer grants Dispatchlet, as tokens. They are encrypted before they are
          stored, are only decrypted to make a request to Buffer for you, and are deleted, and
          revoked at Buffer, when you disconnect.
        </li>
        <li>
          Your answers to the setup questions, and the playbook written from them: your topic,
          sources, things to avoid, schedule, channels and how posts reach Buffer.
        </li>
        <li>
          A record of each run: what it searched for, the stories it found, which it skipped and
          why, the posts it wrote, and how much AI usage the run took. Stories it has already
          covered are kept so it does not post them twice.
        </li>
        <li>
          For posts Dispatchlet creates in Buffer: the Buffer post ID, its status and, once it is
          sent, the link to it and its engagement numbers. It does not read or store your other
          posts.
        </li>
        <li>
          Your Anthropic API key, if you add one. It is encrypted, used only for your runs, and
          deleted when you remove it.
        </li>
        <li>
          Your conversations with an automation’s assistant, and the playbook changes it proposed.
        </li>
        <li>Feedback you send, with the automation or run it was about.</li>
        <li>
          Your invite link, and who joined through it or whose link you joined through. Someone you
          invite is named to you by first name, when they start their free month.
        </li>
        <li>Your time zone and email settings.</li>
        <li>
          If you subscribe: your Paddle customer and subscription IDs, the plan, its status and when
          it renews or ends. Your card and billing details go to Paddle and never reach Dispatchlet.
        </li>
        <li>
          If you turn on browser notifications, the address your browser gives for sending them and
          your browser type.
        </li>
      </ul>
      <p>If you connect other tools to Dispatchlet, it also stores:</p>
      <ul>
        <li>
          The name, access level and last use of each API token. Only a one-way hash of the token is
          kept, so nobody can read it back.
        </li>
        <li>
          For each webhook: its address, its events and an encrypted signing secret, plus a copy of
          each delivery and the reply status for a month. A delivery carries the run or post it is
          about, including the post text, and goes to the address you chose.
        </li>
        <li>
          For each run URL: its name, a one-way hash of the URL’s secret part, and how often it was
          used.
        </li>
        <li>
          If you connect an assistant such as Claude: its name, and an encrypted record of the
          connection, stored by Cloudflare. The assistant receives whatever it asks Dispatchlet for,
          and what it does with that is covered by its own provider’s terms.
        </li>
      </ul>
      <p>
        If you share a run, anyone with its link can see that run’s log and posts until you stop
        sharing it.
      </p>

      <h2>How it is used</h2>
      <p>
        The waiting list got 2 emails: one to confirm your place, and one when Dispatchlet opened.
        The list has since been deleted, so it gets no more.
      </p>
      <p>
        The app uses your data only to run your playbooks and show you the results. Its emails are
        about your runs and your account: a summary after a run that creates posts (with approve
        links for drafts), a failed run, a playbook paused after failed runs, a lost Buffer
        connection, free runs used up, or a webhook switched off. You choose which run emails you
        get in settings. Emails about your account’s access and limits are always sent.
      </p>
      <p>
        It may also send occasional product updates: a few emails a year at most, about new features
        and offers such as invites. Accounts made from 11 December 2026 get them unless they turn
        them off; accounts made before then get them only if they turn them on. Turn them on or off
        in settings, under Notifications. Each one has a link that unsubscribes you in one click,
        and unsubscribing never affects the emails about your runs and account.
      </p>
      <p>
        To research and write, the app sends your setup answers, your playbook, the stories it
        found, the stories it has already covered, your recent posts and how they did, and anything
        you write to an automation’s assistant to Anthropic’s Claude models. Claude searches the web
        and reads pages from Anthropic’s servers, so the sites it visits do not see your details.
        Posts are marked as AI-assisted in Buffer where the network supports it.
      </p>
      <p>Your data is never sold, never used for advertising, and never used to train AI models.</p>
      <p>
        The legal basis for the waiting list was your consent. The legal basis for the app is that
        it is needed to provide the service you signed up for.
      </p>

      <h2>Who handles it</h2>
      <p>
        These services process the data on Dispatchlet’s behalf, under their own data protection
        terms:
      </p>
      <ul>
        <li>Convex stores accounts, playbooks and runs. Its servers are in the United States.</li>
        <li>Buffer handles sign-in, and receives the posts the app creates for you.</li>
        <li>
          Anthropic runs the AI models that research and write, in the United States. Its commercial
          terms do not allow it to train models on this data.
        </li>
        <li>Resend sends the emails, from the United States.</li>
        <li>PostHog records the analytics events, in the European Union.</li>
        <li>Sentry records the error reports, in the United States.</li>
        <li>
          Paddle sells the paid plan as merchant of record, so it collects your payment and billing
          details itself, under its own privacy policy, and tells Dispatchlet the plan’s status.
        </li>
        <li>
          Cloudflare hosts the site, serves it from its worldwide network, and stores the
          connections you make with assistants.
        </li>
      </ul>
      <p>
        This means your data leaves South Africa and the European Union. Each of these providers
        commits to safeguards for international transfers in its data processing terms.
      </p>

      <h2>How long it is kept</h2>
      <p>
        The waiting list, including its email addresses, IP hashes and unsubscribe records, was
        deleted on 11 November 2026. Nothing from it is kept.
      </p>
      <p>
        App data is kept while you have an account. Disconnecting Buffer deletes the tokens and
        channels. Your playbooks and their history are kept, but their runs are skipped until you
        reconnect. Deleting your account in settings deletes everything: your account, playbooks,
        runs, posts, tokens, webhooks, run URLs and notification settings, and ends any assistant
        connections. It also asks Buffer to revoke Dispatchlet’s access. Hourly totals of AI spend
        are kept without anything that links them to you. Posts already in Buffer stay there, under
        your control.
      </p>

      <h2>Your rights</h2>
      <p>
        You can ask to see the data held about you, correct it, delete it, or object to how it is
        used. Email <Contact /> and you will get a reply within 30 days.
      </p>
      <p>
        If you are not happy with the answer, you can complain to the{' '}
        <a href="https://inforegulator.org.za">Information Regulator</a> in South Africa, or to the
        data protection authority where you live.
      </p>

      <h2>Contact</h2>
      <p>
        The information officer is Barry Michael Doyle. Questions about this policy go to{' '}
        <Contact />.
      </p>

      <h2>Changes</h2>
      <p>
        When this policy changes, the date at the top changes. If a change affects how your data is
        used, you will be told by email before it takes effect.
      </p>
    </LegalPage>
  )
}
