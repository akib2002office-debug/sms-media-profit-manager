import PageHeader from '../../components/shared/PageHeader'

function DashboardPage() {
  return (
    <section>
      <PageHeader
        title="Dashboard"
        description="Overview of your SMS media financial performance."
      />

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          'Total SMS Parts',
          'Total Cost',
          'Total Profit',
          'Total Calculations',
        ].map((title) => (
          <div
            key={title}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <p className="text-sm text-slate-500">{title}</p>
            <p className="mt-3 text-2xl font-semibold text-slate-800">—</p>
            <p className="mt-1 text-xs text-slate-400">
              No calculation data yet
            </p>
          </div>
        ))}
      </div>
    </section>
  )
}

export default DashboardPage
