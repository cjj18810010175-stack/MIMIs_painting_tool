import React, { useEffect, useMemo, useState } from 'react'
import {
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileCode2,
  ImagePlus,
  LayoutGrid,
  MessageSquareHeart,
  PictureInPicture2,
  Plus,
  ScanEye,
  Sparkles,
  Trash2,
  Wallet,
  X
} from 'lucide-react'
import type { CommReplyScenario, CommissionOrder, OrderStage } from '@shared/types'
import { EMPTY_CHARACTER_CARD } from '@shared/types'

interface OrdersPageProps {
  onToast: (msg: string) => void
  onJumpToCritiqueWithOrder: (orderId: string) => void
}

const STAGES: Array<{ id: OrderStage; label: string; color: string }> = [
  { id: 'queued', label: '待排期', color: 'var(--ink-muted)' },
  { id: 'draft', label: '草稿阶段', color: 'var(--accent-indigo)' },
  { id: 'lineart', label: '线稿阶段', color: 'var(--accent-terracotta)' },
  { id: 'coloring', label: '铺色上色', color: 'var(--accent-ochre)' },
  { id: 'polishing', label: '细化收尾', color: '#8a6b9e' },
  { id: 'delivered', label: '已交付', color: 'var(--accent-sage)' }
]

const PLATFORMS = ['米画师', '画加', '小红书', '微博', '闲鱼', 'QQ/微信熟客', '其他']
const ORDER_TYPES = ['头像', '胸像', '半身', '全身立绘', '双人/插画', 'Q版', 'OC模板']

const REPLY_SCENARIOS: Array<{ id: CommReplyScenario; label: string }> = [
  { id: 'polite_refuse_extra_revision', label: '婉拒超范围免费改稿' },
  { id: 'confirm_draft', label: '温和催草稿确认' },
  { id: 'request_final_payment', label: '礼貌催尾款/确认收货' },
  { id: 'schedule_delay', label: '排期顺延温和说明' },
  { id: 'quote_and_rules', label: '新客询价与约稿须知' }
]

function getDeadlineBadge(deadline: string, stage: OrderStage): { text: string; urgent: boolean; overdue: boolean } | null {
  if (!deadline || stage === 'delivered') return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const target = new Date(`${deadline}T00:00:00`)
  if (Number.isNaN(target.getTime())) return null
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000)
  if (diffDays < 0) return { text: `已超期 ${Math.abs(diffDays)} 天`, urgent: true, overdue: true }
  if (diffDays === 0) return { text: '今天截稿', urgent: true, overdue: false }
  if (diffDays <= 3) return { text: `剩 ${diffDays} 天`, urgent: true, overdue: false }
  return { text: `${deadline}（剩 ${diffDays} 天）`, urgent: false, overdue: false }
}

export const OrdersPage: React.FC<OrdersPageProps> = ({
  onToast,
  onJumpToCritiqueWithOrder
}) => {
  const [orders, setOrders] = useState<CommissionOrder[]>([])
  const [viewMode, setViewMode] = useState<'board' | 'calendar' | 'finance'>('board')
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)
  const [showNewModal, setShowNewModal] = useState(false)
  const [showReplyDrawer, setShowReplyDrawer] = useState(false)

  // Calendar cursor
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date()
    return { year: d.getFullYear(), month: d.getMonth() }
  })

  // New Order + AI Parse state
  const [rawChat, setRawChat] = useState('')
  const [parsingChat, setParsingChat] = useState(false)
  const [newDraft, setNewDraft] = useState<Omit<CommissionOrder, 'id' | 'createdAt' | 'updatedAt'>>({
    clientName: '',
    platform: '米画师',
    orderType: '头像',
    stage: 'queued',
    price: 0,
    depositPaid: 0,
    finalPaid: false,
    deadline: '',
    characterCard: structuredClone(EMPTY_CHARACTER_CARD),
    refImages: [],
    sai2Path: '',
    rawChatText: '',
    notes: ''
  })
  const [accInput, setAccInput] = useState('')
  const [mustNotInput, setMustNotInput] = useState('')

  // AI Reply Generator state
  const [replyScenario, setReplyScenario] = useState<CommReplyScenario>('confirm_draft')
  const [replyExtra, setReplyExtra] = useState('')
  const [replyOrderId, setReplyOrderId] = useState<string>('')
  const [replyLoading, setReplyLoading] = useState(false)
  const [replyResults, setReplyResults] = useState<Array<{ style: string; text: string }>>([])
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null)

  const loadOrders = async () => {
    const list = await window.mimiApi.listOrders()
    setOrders(list)
  }

  useEffect(() => {
    void loadOrders()
  }, [])

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) ?? null

  const financeSummary = useMemo(() => {
    const now = new Date()
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    let totalValue = 0
    let received = 0
    let pendingBalance = 0
    let thisMonthValue = 0
    let activeCount = 0

    for (const o of orders) {
      totalValue += o.price
      const paid = o.finalPaid ? o.price : Math.min(o.price, o.depositPaid)
      received += paid
      pendingBalance += Math.max(0, o.price - paid)
      if (o.stage !== 'delivered') activeCount += 1
      if (o.createdAt.startsWith(ym) || o.deadline.startsWith(ym)) {
        thisMonthValue += o.price
      }
    }
    return { totalValue, received, pendingBalance, thisMonthValue, activeCount }
  }, [orders])

  const handleAiParseChat = async () => {
    if (!rawChat.trim()) {
      onToast('先粘贴一段甲方的约稿聊天或设定文字再提取哦')
      return
    }
    setParsingChat(true)
    try {
      const parsed = await window.mimiApi.aiParseOrderChat(rawChat, newDraft.refImages)
      setNewDraft((prev) => ({
        ...prev,
        clientName: parsed.clientName || prev.clientName,
        platform: parsed.platform || prev.platform,
        orderType: parsed.orderType || prev.orderType,
        price: parsed.price ?? prev.price,
        deadline: parsed.deadline || prev.deadline,
        characterCard: {
          ...prev.characterCard,
          ...parsed.characterCard
        },
        rawChatText: rawChat,
        notes: parsed.notes || prev.notes
      }))
      setAccInput((parsed.characterCard.accessories ?? []).join('、'))
      setMustNotInput((parsed.characterCard.mustNotDo ?? []).join('、'))
      onToast('AI 已整理好结构化人设需求卡，请核对后保存建单')
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'AI 解析失败，请检查设置中的文本/视觉 API')
    } finally {
      setParsingChat(false)
    }
  }

  const handleCreateOrder = async () => {
    const accessories = accInput
      .split(/[,，、;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    const mustNotDo = mustNotInput
      .split(/[,，、;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)

    const created = await window.mimiApi.createOrder({
      ...newDraft,
      clientName: newDraft.clientName.trim() || '新甲方',
      rawChatText: rawChat,
      characterCard: {
        ...newDraft.characterCard,
        accessories,
        mustNotDo
      },
      refImages: []
    })

    if (newDraft.refImages.length > 0) {
      await window.mimiApi.importOrderRefImages(created.id, newDraft.refImages)
    }

    setShowNewModal(false)
    setRawChat('')
    setAccInput('')
    setMustNotInput('')
    setNewDraft({
      clientName: '',
      platform: '米画师',
      orderType: '头像',
      stage: 'queued',
      price: 0,
      depositPaid: 0,
      finalPaid: false,
      deadline: '',
      characterCard: structuredClone(EMPTY_CHARACTER_CARD),
      refImages: [],
      sai2Path: '',
      rawChatText: '',
      notes: ''
    })
    await loadOrders()
    setSelectedOrderId(created.id)
    onToast(`已建单：${created.clientName} · ${created.orderType}`)
  }

  const handleAdvanceStage = async (order: CommissionOrder, nextStage: OrderStage) => {
    await window.mimiApi.updateOrder(order.id, { stage: nextStage })
    await loadOrders()
    onToast(`《${order.clientName}》已更新为「${STAGES.find((s) => s.id === nextStage)?.label}」`)
  }

  const handleAddRefsToExisting = async (order: CommissionOrder) => {
    const picked = await window.mimiApi.pickImageFiles('导入甲方 OC 人设参考图')
    if (picked.length === 0) return
    await window.mimiApi.importOrderRefImages(order.id, picked)
    await loadOrders()
    onToast(`已为《${order.clientName}》添加 ${picked.length} 张人设参考图`)
  }

  const handlePinOrderRefs = async (order: CommissionOrder) => {
    try {
      const added = await window.mimiApi.pinOrderRefsToPinboard(order.id)
      onToast(`已将 ${added.length} 张甲方人设图一键贴入置顶参考浮窗`)
    } catch (err) {
      onToast(err instanceof Error ? err.message : '贴图失败')
    }
  }

  const handleLinkSai2 = async (order: CommissionOrder) => {
    const file = await window.mimiApi.pickArtworkFile('选择该约稿单对应的 .sai2 / .psd 画稿')
    if (!file) return
    await window.mimiApi.updateOrder(order.id, { sai2Path: file })
    await loadOrders()
    onToast('已绑定对应画稿工程路径')
  }

  const handleGenerateReplies = async () => {
    setReplyLoading(true)
    try {
      const list = await window.mimiApi.aiGenerateOrderReply({
        scenario: replyScenario,
        orderId: replyOrderId || null,
        extraContext: replyExtra
      })
      setReplyResults(list)
    } catch (err) {
      onToast(err instanceof Error ? err.message : '话术生成失败，请检查设置中的文本 API')
    } finally {
      setReplyLoading(false)
    }
  }

  // Calendar days calculation
  const calendarCells = useMemo(() => {
    const first = new Date(calMonth.year, calMonth.month, 1)
    const startWeekday = first.getDay() // 0 Sun .. 6 Sat
    const daysInMonth = new Date(calMonth.year, calMonth.month + 1, 0).getDate()
    const cells: Array<{ dateStr: string | null; day: number | null; items: CommissionOrder[] }> = []

    for (let i = 0; i < startWeekday; i++) {
      cells.push({ dateStr: null, day: null, items: [] })
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${calMonth.year}-${String(calMonth.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      cells.push({
        dateStr,
        day: d,
        items: orders.filter((o) => o.deadline === dateStr)
      })
    }
    return cells
  }, [calMonth, orders])

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h2 className="page-title">约稿排单与甲方管家</h2>
          <p className="page-subtitle">
            纯本地安全建单（零账号风控）；粘贴甲方聊天让 AI 生成人设卡，一键联动置顶参考浮窗与审图查漏。
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className="btn"
            onClick={() => {
              setReplyOrderId(selectedOrderId ?? orders[0]?.id ?? '')
              setShowReplyDrawer(true)
            }}
          >
            <MessageSquareHeart size={15} />
            AI 高情商话术
          </button>
          <button className="btn btn-primary" onClick={() => setShowNewModal(true)}>
            <Plus size={15} />
            新建约稿单
          </button>
        </div>
      </div>

      {/* View Switcher & Compact Metrics */}
      <div
        className="paper-card"
        style={{
          padding: '12px 16px',
          marginBottom: 18,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12
        }}
      >
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            className={`btn btn-sm ${viewMode === 'board' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setViewMode('board')}
          >
            <LayoutGrid size={14} />
            排单看板
          </button>
          <button
            className={`btn btn-sm ${viewMode === 'calendar' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setViewMode('calendar')}
          >
            <Calendar size={14} />
            截稿月历
          </button>
          <button
            className={`btn btn-sm ${viewMode === 'finance' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setViewMode('finance')}
          >
            <Wallet size={14} />
            收款与月收入
          </button>
        </div>

        <div style={{ display: 'flex', gap: 14, fontSize: 12.5, color: 'var(--ink-secondary)' }}>
          <span>
            进行中 <strong style={{ color: 'var(--ink-primary)' }}>{financeSummary.activeCount}</strong> 单
          </span>
          <span>
            本月额 <strong className="mono" style={{ color: 'var(--accent-terracotta)' }}>¥{financeSummary.thisMonthValue}</strong>
          </span>
          <span>
            已入账 <strong className="mono" style={{ color: 'var(--accent-sage)' }}>¥{financeSummary.received}</strong>
          </span>
          <span>
            待收尾款 <strong className="mono" style={{ color: 'var(--accent-ochre)' }}>¥{financeSummary.pendingBalance}</strong>
          </span>
        </div>
      </div>

      {/* VIEW 1: KANBAN BOARD */}
      {viewMode === 'board' && (
        <div style={{ display: 'grid', gridTemplateColumns: selectedOrder ? 'minmax(0, 1fr) 370px' : '1fr', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12, alignContent: 'start' }}>
            {STAGES.map((stage) => {
              const colOrders = orders.filter((o) => o.stage === stage.id)
              return (
                <div key={stage.id} className="paper-card-soft" style={{ padding: 12, minHeight: 200 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingBottom: 8,
                      marginBottom: 10,
                      borderBottom: '1px dashed var(--border-subtle)'
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: 13, color: stage.color }}>
                      {stage.label}
                    </span>
                    <span className="pill" style={{ fontSize: 11 }}>
                      {colOrders.length}
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {colOrders.length === 0 ? (
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)', textAlign: 'center', padding: '18px 0' }}>
                        暂无单子
                      </div>
                    ) : (
                      colOrders.map((order) => {
                        const ddl = getDeadlineBadge(order.deadline, order.stage)
                        const isSelected = order.id === selectedOrderId
                        return (
                          <div
                            key={order.id}
                            className="paper-card"
                            style={{
                              padding: 11,
                              cursor: 'pointer',
                              borderColor: isSelected ? 'var(--accent-terracotta)' : undefined,
                              background: isSelected ? 'var(--accent-terracotta-soft)' : undefined
                            }}
                            onClick={() => setSelectedOrderId(order.id)}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                              <strong style={{ fontSize: 13.5 }}>{order.clientName}</strong>
                              <span className="pill" style={{ fontSize: 10.5 }}>
                                {order.platform}
                              </span>
                            </div>

                            <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 4 }}>
                              {order.orderType}
                              {order.characterCard.characterName ? ` · OC「${order.characterCard.characterName}」` : ''}
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, gap: 6, flexWrap: 'wrap' }}>
                              <span className="mono" style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-terracotta)' }}>
                                ¥{order.price}
                              </span>
                              {ddl && (
                                <span
                                  className={`pill ${ddl.overdue ? '' : ddl.urgent ? 'pill-ochre' : ''}`}
                                  style={{
                                    fontSize: 10.5,
                                    background: ddl.overdue ? 'var(--accent-rose-soft)' : undefined,
                                    color: ddl.overdue ? 'var(--accent-rose)' : undefined
                                  }}
                                >
                                  <CalendarClock size={10} />
                                  {ddl.text}
                                </span>
                              )}
                            </div>
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Right Order Detail Panel */}
          {selectedOrder && (
            <div className="paper-card" style={{ padding: 18, alignSelf: 'start', position: 'sticky', top: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div>
                  <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 18 }}>
                    {selectedOrder.clientName}
                  </h3>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                    {selectedOrder.platform} · {selectedOrder.orderType} · ¥{selectedOrder.price}
                  </div>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => setSelectedOrderId(null)}>
                  <X size={14} />
                </button>
              </div>

              {/* Stage Selector */}
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 5 }}>当前绘画阶段</div>
                <select
                  className="select"
                  value={selectedOrder.stage}
                  onChange={(e) => void handleAdvanceStage(selectedOrder, e.target.value as OrderStage)}
                >
                  {STAGES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Payment Quick Toggle */}
              <div className="paper-card-soft" style={{ marginBottom: 12, fontSize: 12.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div>定金已付：<strong className="mono">¥{selectedOrder.depositPaid}</strong></div>
                  <div style={{ color: 'var(--ink-muted)', marginTop: 2 }}>
                    截稿日：{selectedOrder.deadline || '未定'}
                  </div>
                </div>
                <button
                  className={`btn btn-sm ${selectedOrder.finalPaid ? 'btn-sage' : ''}`}
                  onClick={async () => {
                    await window.mimiApi.updateOrder(selectedOrder.id, {
                      finalPaid: !selectedOrder.finalPaid
                    })
                    await loadOrders()
                  }}
                >
                  <CheckCircle2 size={13} />
                  {selectedOrder.finalPaid ? '尾款已结清' : '标记尾款已付'}
                </button>
              </div>

              {/* Structured OC Character Card */}
              <div className="paper-card-soft" style={{ marginBottom: 12, fontSize: 12.5, lineHeight: 1.6 }}>
                <div style={{ fontWeight: 700, marginBottom: 6, color: 'var(--accent-terracotta)' }}>
                  OC 人设需求卡 {selectedOrder.characterCard.characterName ? `· ${selectedOrder.characterCard.characterName}` : ''}
                </div>
                {selectedOrder.characterCard.hair && <div><strong>发型发色：</strong>{selectedOrder.characterCard.hair}</div>}
                {selectedOrder.characterCard.eyes && <div><strong>瞳色眼妆：</strong>{selectedOrder.characterCard.eyes}</div>}
                {selectedOrder.characterCard.outfit && <div><strong>服装配色：</strong>{selectedOrder.characterCard.outfit}</div>}
                {selectedOrder.characterCard.poseAndMood && <div><strong>动作氛围：</strong>{selectedOrder.characterCard.poseAndMood}</div>}
                {selectedOrder.characterCard.canvasSpec && <div><strong>画幅要求：</strong>{selectedOrder.characterCard.canvasSpec}</div>}
                {selectedOrder.characterCard.accessories.length > 0 && (
                  <div style={{ marginTop: 6 }}>
                    <strong>防漏画特征清单：</strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                      {selectedOrder.characterCard.accessories.map((a) => (
                        <span key={a} className="pill pill-ochre" style={{ fontSize: 11 }}>{a}</span>
                      ))}
                    </div>
                  </div>
                )}
                {selectedOrder.characterCard.mustNotDo.length > 0 && (
                  <div style={{ marginTop: 6 }}>
                    <strong style={{ color: 'var(--accent-rose)' }}>甲方雷点/禁改：</strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                      {selectedOrder.characterCard.mustNotDo.map((m) => (
                        <span key={m} className="pill" style={{ background: 'var(--accent-rose-soft)', color: 'var(--accent-rose)', fontSize: 11 }}>
                          {m}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {selectedOrder.notes && (
                  <div style={{ marginTop: 6, color: 'var(--ink-secondary)' }}>
                    <strong>备注：</strong>{selectedOrder.notes}
                  </div>
                )}
              </div>

              {/* OC Reference Images */}
              <div style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                    甲方人设图（{selectedOrder.refImages.length}）
                  </span>
                  <button className="btn btn-sm" onClick={() => void handleAddRefsToExisting(selectedOrder)}>
                    <ImagePlus size={12} />
                    添加参考图
                  </button>
                </div>
                {selectedOrder.refImages.length > 0 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                    {selectedOrder.refImages.map((imgPath) => (
                      <div key={imgPath} className="neutral-frame" style={{ aspectRatio: '1 / 1' }}>
                        <img
                          src={window.mimiApi.toFileUrl(imgPath)}
                          alt="OC ref"
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Deep Cross-Module Actions */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  className="btn btn-primary btn-sm"
                  style={{ width: '100%' }}
                  onClick={() => void handlePinOrderRefs(selectedOrder)}
                >
                  <PictureInPicture2 size={14} />
                  一键把人设图贴入置顶浮窗
                </button>
                <button
                  className="btn btn-indigo btn-sm"
                  style={{ width: '100%' }}
                  onClick={() => onJumpToCritiqueWithOrder(selectedOrder.id)}
                >
                  <ScanEye size={14} />
                  带此人设卡去 AI 审图查漏
                </button>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="btn btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => void handleLinkSai2(selectedOrder)}
                  >
                    <FileCode2 size={13} />
                    {selectedOrder.sai2Path ? '更换 .sai2 工程' : '关联 .sai2 画稿'}
                  </button>
                  {selectedOrder.sai2Path && (
                    <button
                      className="btn btn-sm"
                      onClick={() => void window.mimiApi.openInExplorer(selectedOrder.sai2Path)}
                    >
                      定位
                    </button>
                  )}
                </div>
                <button
                  className="btn btn-danger-ghost btn-sm"
                  onClick={async () => {
                    await window.mimiApi.deleteOrder(selectedOrder.id)
                    setSelectedOrderId(null)
                    await loadOrders()
                    onToast('已删除该约稿单')
                  }}
                >
                  <Trash2 size={13} />
                  删除约稿单
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: DEADLINE CALENDAR */}
      {viewMode === 'calendar' && (
        <div className="paper-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <button
              className="btn btn-sm"
              onClick={() =>
                setCalMonth((c) =>
                  c.month === 0 ? { year: c.year - 1, month: 11 } : { year: c.year, month: c.month - 1 }
                )
              }
            >
              <ChevronLeft size={14} />
              上个月
            </button>
            <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 18 }}>
              {calMonth.year} 年 {calMonth.month + 1} 月截稿日历
            </h3>
            <button
              className="btn btn-sm"
              onClick={() =>
                setCalMonth((c) =>
                  c.month === 11 ? { year: c.year + 1, month: 0 } : { year: c.year, month: c.month + 1 }
                )
              }
            >
              下个月
              <ChevronRight size={14} />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6 }}>
            {['日', '一', '二', '三', '四', '五', '六'].map((w) => (
              <div key={w} style={{ textAlign: 'center', fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', paddingBottom: 6 }}>
                周{w}
              </div>
            ))}
            {calendarCells.map((cell, idx) => (
              <div
                key={idx}
                className="paper-card-soft"
                style={{
                  minHeight: 88,
                  padding: 8,
                  opacity: cell.day ? 1 : 0.35
                }}
              >
                {cell.day && (
                  <>
                    <div className="mono" style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)', marginBottom: 4 }}>
                      {cell.day}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {cell.items.map((o) => (
                        <button
                          key={o.id}
                          onClick={() => {
                            setSelectedOrderId(o.id)
                            setViewMode('board')
                          }}
                          style={{
                            border: 'none',
                            borderRadius: 6,
                            padding: '3px 6px',
                            fontSize: 11,
                            textAlign: 'left',
                            cursor: 'pointer',
                            background: o.stage === 'delivered' ? 'var(--accent-sage-soft)' : 'var(--accent-terracotta-soft)',
                            color: o.stage === 'delivered' ? 'var(--accent-sage)' : 'var(--accent-terracotta)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }}
                          title={`${o.clientName} · ${o.orderType} · ¥${o.price}`}
                        >
                          {o.clientName} · {o.orderType}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIEW 3: FINANCE LEDGER */}
      {viewMode === 'finance' && (
        <div className="paper-card">
          <div className="grid-3" style={{ marginBottom: 18 }}>
            <div className="paper-card-soft">
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>累计接单总额</div>
              <div className="mono" style={{ fontSize: 26, fontWeight: 700, marginTop: 6 }}>
                ¥{financeSummary.totalValue}
              </div>
            </div>
            <div className="paper-card-soft">
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>已落袋实收（定金+尾款）</div>
              <div className="mono" style={{ fontSize: 26, fontWeight: 700, marginTop: 6, color: 'var(--accent-sage)' }}>
                ¥{financeSummary.received}
              </div>
            </div>
            <div className="paper-card-soft">
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>待收尾款合计</div>
              <div className="mono" style={{ fontSize: 26, fontWeight: 700, marginTop: 6, color: 'var(--accent-ochre)' }}>
                ¥{financeSummary.pendingBalance}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {orders.map((o) => {
              const paid = o.finalPaid ? o.price : Math.min(o.price, o.depositPaid)
              const balance = Math.max(0, o.price - paid)
              return (
                <div
                  key={o.id}
                  className="paper-card-soft"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
                >
                  <div>
                    <strong>{o.clientName}</strong>
                    <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--ink-secondary)' }}>
                      {o.platform} · {o.orderType} · {STAGES.find((s) => s.id === o.stage)?.label}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <span className="mono" style={{ fontSize: 13 }}>总额 ¥{o.price}</span>
                    <span className="mono" style={{ fontSize: 12.5, color: 'var(--accent-sage)' }}>已付 ¥{paid}</span>
                    <span className="mono" style={{ fontSize: 12.5, color: balance > 0 ? 'var(--accent-ochre)' : 'var(--ink-muted)' }}>
                      待收 ¥{balance}
                    </span>
                    <button
                      className={`btn btn-sm ${o.finalPaid ? 'btn-sage' : ''}`}
                      onClick={async () => {
                        await window.mimiApi.updateOrder(o.id, { finalPaid: !o.finalPaid })
                        await loadOrders()
                      }}
                    >
                      {o.finalPaid ? '已结清' : '记为结清'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* MODAL: NEW ORDER WITH AI CHAT EXTRACTION */}
      {showNewModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 90,
            background: 'rgba(30, 26, 22, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20
          }}
        >
          <div className="paper-card" style={{ width: '100%', maxWidth: 780, maxHeight: '88vh', overflowY: 'auto', padding: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 20 }}>
                新建约稿单（支持 AI 粘贴聊天一键整理）
              </h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowNewModal(false)}>
                <X size={16} />
              </button>
            </div>

            {/* AI Chat Paste Box */}
            <div className="paper-card-soft" style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <strong style={{ fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={15} color="var(--accent-indigo)" />
                  步骤 1（省事神器）：粘贴甲方发来的散乱文字或先选人设图，点 AI 自动提取
                </strong>
                <button
                  className="btn btn-sm"
                  onClick={async () => {
                    const picked = await window.mimiApi.pickImageFiles('选择甲方人设参考图')
                    if (picked.length > 0) {
                      setNewDraft((d) => ({ ...d, refImages: Array.from(new Set([...d.refImages, ...picked])) }))
                    }
                  }}
                >
                  <ImagePlus size={13} />
                  附带人设图（已选 {newDraft.refImages.length} 张）
                </button>
              </div>
              <textarea
                className="textarea"
                placeholder="把甲方在米画师/微信/小红书发的一大段设定、价格、截稿日直接粘贴在这里…"
                value={rawChat}
                onChange={(e) => setRawChat(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                <button
                  className="btn btn-indigo btn-sm"
                  disabled={parsingChat}
                  onClick={() => void handleAiParseChat()}
                >
                  <Sparkles size={13} />
                  {parsingChat ? 'AI 正在提取人设与排期…' : 'AI 自动整理成需求卡'}
                </button>
              </div>
            </div>

            {/* Structured Order Fields */}
            <div className="grid-3" style={{ gap: 10, marginBottom: 12 }}>
              <div>
                <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>甲方昵称 *</label>
                <input
                  className="input"
                  value={newDraft.clientName}
                  onChange={(e) => setNewDraft((d) => ({ ...d, clientName: e.target.value }))}
                  placeholder="例如：阿茶老板"
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>约稿平台</label>
                <select
                  className="select"
                  value={newDraft.platform}
                  onChange={(e) => setNewDraft((d) => ({ ...d, platform: e.target.value }))}
                >
                  {PLATFORMS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>稿件类型</label>
                <select
                  className="select"
                  value={newDraft.orderType}
                  onChange={(e) => setNewDraft((d) => ({ ...d, orderType: e.target.value }))}
                >
                  {ORDER_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>总报价（¥）</label>
                <input
                  className="input mono"
                  type="number"
                  min={0}
                  value={newDraft.price}
                  onChange={(e) => setNewDraft((d) => ({ ...d, price: Number(e.target.value) || 0 }))}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>已收定金（¥）</label>
                <input
                  className="input mono"
                  type="number"
                  min={0}
                  value={newDraft.depositPaid}
                  onChange={(e) => setNewDraft((d) => ({ ...d, depositPaid: Number(e.target.value) || 0 }))}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>截稿日期（DDL）</label>
                <input
                  className="input mono"
                  type="date"
                  value={newDraft.deadline}
                  onChange={(e) => setNewDraft((d) => ({ ...d, deadline: e.target.value }))}
                />
              </div>
            </div>

            <div className="paper-card-soft" style={{ marginBottom: 14 }}>
              <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 10 }}>OC 人设需求卡（审图时将自动逐条查漏）</div>
              <div className="grid-2" style={{ gap: 10 }}>
                <input
                  className="input"
                  placeholder="角色/OC 名称"
                  value={newDraft.characterCard.characterName}
                  onChange={(e) =>
                    setNewDraft((d) => ({
                      ...d,
                      characterCard: { ...d.characterCard, characterName: e.target.value }
                    }))
                  }
                />
                <input
                  className="input"
                  placeholder="发色与发型（例如：银白长卷发+蓝挑染）"
                  value={newDraft.characterCard.hair}
                  onChange={(e) =>
                    setNewDraft((d) => ({
                      ...d,
                      characterCard: { ...d.characterCard, hair: e.target.value }
                    }))
                  }
                />
                <input
                  className="input"
                  placeholder="瞳色与眼妆（例如：异瞳左金右蓝+左眼下泪痣）"
                  value={newDraft.characterCard.eyes}
                  onChange={(e) =>
                    setNewDraft((d) => ({
                      ...d,
                      characterCard: { ...d.characterCard, eyes: e.target.value }
                    }))
                  }
                />
                <input
                  className="input"
                  placeholder="服装与花纹"
                  value={newDraft.characterCard.outfit}
                  onChange={(e) =>
                    setNewDraft((d) => ({
                      ...d,
                      characterCard: { ...d.characterCard, outfit: e.target.value }
                    }))
                  }
                />
                <input
                  className="input"
                  placeholder="防漏画关键饰品/特征（用顿号隔开：银十字耳钉、泪痣、发卡）"
                  value={accInput}
                  onChange={(e) => setAccInput(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="甲方雷点/不可改项（用顿号隔开）"
                  value={mustNotInput}
                  onChange={(e) => setMustNotInput(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="动作与表情氛围"
                  value={newDraft.characterCard.poseAndMood}
                  onChange={(e) =>
                    setNewDraft((d) => ({
                      ...d,
                      characterCard: { ...d.characterCard, poseAndMood: e.target.value }
                    }))
                  }
                />
                <input
                  className="input"
                  placeholder="画幅尺寸与用途"
                  value={newDraft.characterCard.canvasSpec}
                  onChange={(e) =>
                    setNewDraft((d) => ({
                      ...d,
                      characterCard: { ...d.characterCard, canvasSpec: e.target.value }
                    }))
                  }
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button className="btn" onClick={() => setShowNewModal(false)}>取消</button>
              <button className="btn btn-primary" onClick={() => void handleCreateOrder()}>
                保存并加入排单
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: AI HIGH-EQ COMMUNICATION REPLY GENERATOR */}
      {showReplyDrawer && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 90,
            background: 'rgba(30, 26, 22, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20
          }}
        >
          <div className="paper-card" style={{ width: '100%', maxWidth: 660, maxHeight: '86vh', overflowY: 'auto', padding: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 19 }}>
                AI 高情商甲方沟通话术助手
              </h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowReplyDrawer(false)}>
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {REPLY_SCENARIOS.map((s) => (
                <button
                  key={s.id}
                  className={`tag-chip ${replyScenario === s.id ? 'selected' : ''}`}
                  onClick={() => setReplyScenario(s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="grid-2" style={{ gap: 10, marginBottom: 12 }}>
              <div>
                <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>关联约稿单（选填）</label>
                <select
                  className="select"
                  value={replyOrderId}
                  onChange={(e) => setReplyOrderId(e.target.value)}
                >
                  <option value="">不关联具体单子</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.clientName} · {o.orderType}（¥{o.price}）
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>补充具体情况（选填）</label>
                <input
                  className="input"
                  value={replyExtra}
                  onChange={(e) => setReplyExtra(e.target.value)}
                  placeholder="例如：上色阶段要求大改动作，希望加收 30%"
                />
              </div>
            </div>

            <button
              className="btn btn-primary"
              style={{ width: '100%', marginBottom: 16 }}
              disabled={replyLoading}
              onClick={() => void handleGenerateReplies()}
            >
              <Sparkles size={15} />
              {replyLoading ? '正在酝酿高情商回复…' : '一键生成 2 版高情商话术'}
            </button>

            {replyResults.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {replyResults.map((r, idx) => (
                  <div key={idx} className="paper-card-soft">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span className="pill pill-terracotta">{r.style}</span>
                      <button
                        className="btn btn-sm"
                        onClick={async () => {
                          await navigator.clipboard.writeText(r.text)
                          setCopiedIdx(idx)
                          onToast('已复制话术，直接粘贴发给甲方即可')
                          setTimeout(() => setCopiedIdx(null), 1500)
                        }}
                      >
                        {copiedIdx === idx ? <Check size={12} /> : <Copy size={12} />}
                        {copiedIdx === idx ? '已复制' : '一键复制'}
                      </button>
                    </div>
                    <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>
                      {r.text}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
