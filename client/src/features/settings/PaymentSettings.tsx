import { useEffect, useState } from 'react'
import { FileText } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { paymentConfigApi, type PaymentConfig } from '@/lib/payments/config'
import { cta, eyebrow, eyebrowMuted, subTitle } from '@/lib/typography'
import { FormField, StatusItem } from '@/components/flowy'

/**
 * Cấu hình thanh toán của chính cửa hàng (mô hình nhiều shop).
 * Shop tự tạo webhook trên SePay với secret của mình, dán secret vào đây, rồi dán
 * đường dẫn webhook trả về vào SePay.
 *
 * Server không bao giờ trả lại secret dạng plaintext: chỉ hiện 4 ký tự cuối.
 */
export function PaymentSettings() {
  const [config, setConfig] = useState<PaymentConfig | null>(null)
  const [secret, setSecret] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)

  function load() {
    setError('')
    paymentConfigApi
      .get()
      .then((result) => setConfig(result.payment))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Không tải được cấu hình thanh toán.'),
      )
  }

  useEffect(() => {
    let active = true
    paymentConfigApi
      .get()
      .then((result) => {
        if (active) setConfig(result.payment)
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Không tải được cấu hình thanh toán.')
      })
    return () => {
      active = false
    }
  }, [])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!secret.trim()) {
      setError('Dán secret key của webhook SePay trước khi lưu.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await paymentConfigApi.set({ secret: secret.trim(), provider: 'sepay' })
      setConfig(result.payment)
      setSecret('')
      toast.success('Đã lưu secret thanh toán.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được secret.')
    } finally {
      setBusy(false)
    }
  }

  async function clear() {
    setBusy(true)
    setError('')
    try {
      const result = await paymentConfigApi.clear()
      setConfig(result.payment)
      toast.success('Đã xoá secret. Cửa hàng tạm thời không nhận được webhook thanh toán.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xoá được secret.')
    } finally {
      setBusy(false)
    }
  }

  function copy(text: string) {
    navigator.clipboard?.writeText(text).then(
      () => toast.success('Đã sao chép.'),
      () => toast.error('Không sao chép được. Bạn chọn và copy tay nhé.'),
    )
  }

  if (error && !config) {
    return (
      <div role="alert" className="flex items-center gap-2 text-sm text-risk-high">
        {error}
        <Button variant="outline" size="sm" onClick={load}>
          Thử lại
        </Button>
      </div>
    )
  }

  if (!config) return <p className="text-sm text-muted-foreground">Đang tải cấu hình thanh toán…</p>

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <section className="flex flex-col gap-4 border border-border p-5" aria-labelledby="webhook-status-title">
        <header className="flex flex-col gap-1">
          <p className={`m-0 ${eyebrow}`}>SePay</p>
          <h2 id="webhook-status-title" className={`m-0 ${subTitle}`}>Trạng thái xác thực webhook</h2>
        </header>
        <ul role="status" className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
          {config.hasSecret ? (
            <StatusItem tone="good">
              <span>Đã cấu hình. Secret đang lưu: <span className="tabular-nums">{config.secretMask}</span></span>
            </StatusItem>
          ) : (
            <StatusItem tone="warn"><span>Chưa cấu hình. Cửa hàng chưa nhận được thanh toán tự động.</span></StatusItem>
          )}
        </ul>

        <div className="flex flex-col gap-2 border-t border-border pt-4">
          <span className={eyebrowMuted}>
            Đường dẫn webhook dán vào SePay
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <code className="border border-border px-2 py-1 text-xs break-all">{config.webhookPath}</code>
            <Button variant="outline" size="sm" onClick={() => copy(config.webhookPath)}>
              Sao chép đường dẫn
            </Button>
          </div>
          <p className="m-0 text-xs text-muted-foreground">
            Trên SePay, tạo webhook với URL đầy đủ là <code className="break-all">https://&lt;tên-miền-máy-chủ&gt;{config.webhookPath}</code>{' '}
            và chọn xác thực HMAC-SHA256.
          </p>
        </div>

        {!config.encryptionConfigured && (
          <p className="m-0 border border-risk-high px-3 py-2 text-sm text-risk-high">
            Máy chủ chưa có APP_ENCRYPTION_KEY nên chưa lưu được secret. Báo người quản trị máy chủ.
          </p>
        )}
      </section>

      <form className="flex flex-col gap-4 border border-border p-5" onSubmit={submit}>
        <FormField
          label="Secret key của webhook SePay"
          secret="secret"
          autoComplete="off"
          placeholder="Dán secret SePay cấp khi tạo webhook"
          value={secret}
          onChange={setSecret}
          hint="Secret được mã hoá trước khi lưu và không hiển thị lại. Nếu quên, tạo secret mới trên SePay rồi dán lại vào đây."
        />
        <div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setHelpOpen(true)}>
            <FileText />
            Hướng dẫn lấy webhook secret trên SePay
          </Button>
        </div>
        {error && (
          <p role="alert" className="m-0 border border-risk-high p-3 text-sm text-risk-high">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="lg" className={cta} disabled={busy}>
            Lưu secret
          </Button>
          {config.hasSecret && (
            <Button type="button" variant="destructive" disabled={busy} onClick={clear}>
              Xoá secret
            </Button>
          )}
        </div>
      </form>

      <section className="flex flex-col gap-2 border border-border p-5" aria-labelledby="receiving-account-title">
        <h2 id="receiving-account-title" className={`m-0 ${subTitle}`}>Tài khoản nhận tiền</h2>
        <p className="m-0 text-sm">
          Số tài khoản: <span className="tabular-nums">{config.bankAccountNumber ?? 'chưa đặt'}</span>
        </p>
        <p className="m-0 text-xs text-muted-foreground">
          Số tài khoản và mã ngân hàng dùng để tạo mã VietQR cho khách. Sửa ở phần thông tin chuyển khoản phía trên.
        </p>
      </section>

      {helpOpen && (
        <Dialog open onOpenChange={(open) => !open && setHelpOpen(false)}>
          <DialogContent showCloseButton={false} className="app-surface max-h-[85dvh] w-[calc(100%-2rem)] overflow-x-hidden overflow-y-auto rounded-card shadow-overlay sm:max-w-md">
            <DialogHeader><DialogTitle>Lấy webhook secret trên SePay</DialogTitle></DialogHeader>
            <div className="flex min-w-0 flex-col gap-3 text-sm">
              <ol className="m-0 flex min-w-0 list-decimal flex-col gap-2 pl-5">
                <li className="break-words">Đăng nhập <b>my.sepay.vn</b> bằng tài khoản của shop và liên kết tài khoản ngân hàng nhận tiền (nếu chưa).</li>
                <li className="break-words">Mở mục <b>Tích hợp → Webhooks</b> rồi chọn <b>Thêm webhook</b>.</li>
                <li className="min-w-0 break-words">Dán URL webhook: ghép tên miền máy chủ với đường dẫn <code className="break-all">{config.webhookPath}</code>. Ví dụ:
                  <code className="mt-1 block break-all">{`https://flowy.api.vientruong.site${config.webhookPath}`}</code>
                </li>
                <li className="break-words">Chọn giao dịch <b>Tiền vào</b> và bật <b>Chỉ gửi khi có mã thanh toán</b> (mã DH) để bớt dữ liệu rác.</li>
                <li className="break-words">Ở bước <b>Bảo mật</b> của webhook, chọn <b>HMAC-SHA256</b>. SePay cho tạo Secret Key tự động hoặc tự nhập — bấm tạo rồi sao chép.</li>
                <li className="break-words">Bấm lưu webhook. Secret Key chỉ hiển thị đầy đủ một lần; mở lại chỉ thấy 4 ký tự cuối.</li>
                <li>Dán vào ô Secret key bên cạnh rồi bấm <b>Lưu secret</b>.</li>
              </ol>
              <p className="m-0 text-muted-foreground">Mỗi shop dùng tài khoản SePay riêng, không dùng chung secret. Nếu quên secret, tạo lại secret trên SePay rồi dán lại vào đây.</p>
              <p className="m-0 text-xs text-muted-foreground">URL phải là tên miền HTTPS công khai; localhost không nhận được webhook. Máy chủ cần có APP_ENCRYPTION_KEY để lưu secret.</p>
            </div>
            <DialogFooter><Button type="button" onClick={() => setHelpOpen(false)}>Đã hiểu</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
