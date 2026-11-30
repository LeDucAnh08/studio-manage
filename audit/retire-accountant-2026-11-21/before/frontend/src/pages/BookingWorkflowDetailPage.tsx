import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { bookingDraftFromOrder, writeBookingDraft } from '../services/bookingDraft';
import { toast } from 'react-toastify';
import {
  OrderButton as Button,
  OrderInput as Input,
  OrderTextarea as Textarea,
  OrderSelect,
} from '../components/customer/CustomerOrderControls';
import { useCustomerAppearance } from '../components/customer/CustomerAppearance';
import { CustomerPrice } from '../components/customer/CustomerPrice';
import { CustomerPriceBreakdown } from '../components/customer/CustomerPriceBreakdown';
import { BookingOrderProgress } from '../components/customer/BookingOrderProgress';
import { useCurrentTime } from '../components/customer/useCurrentTime';
import { CustomerBookingIntake } from '../components/customer/CustomerBookingIntake';
import { DepositPaymentPanel } from '../components/customer/DepositPaymentPanel';
import { DepositCheckout } from '../components/customer/DepositCheckout';
import { BookingCostumeDetails } from '../components/customer/BookingCostumeDetails';
import '../styles/customer-orders.css';
import { useAuth } from '../context/AuthContext';
import { bookingService, type Booking } from '../services/bookingService';
import {
  bookingWorkflowService,
  bookingOrderStatusLabel,
  bookingOrderStageLabels,
  getBookingOrderStage,
  type BookingOrderStage,
  type BookingWorkflowAction,
  type BookingWorkflowDto,
  type EditableWorkflowMember,
  type PaymentInstructions,
  type WorkflowMember,
  createWorkflowRequestId,
} from '../services/bookingWorkflowService';
import { AdminYearbookOrder } from '../components/AdminYearbookOrder';
import { PhotographerOrder } from '../components/PhotographerOrder';
import { isPersonalPhotographer } from '../utils/staffRole';
import { BookingPhotographer } from '../components/BookingPhotographer';
import { PhotographerAvailabilityPicker } from '../components/PhotographerAvailabilityPicker';
import {
  photographerWindow,
  availabilityKey,
  type AvailabilityResult,
} from '../services/photographerService';

type Workflow = BookingWorkflowDto['workflow'];
const photographerMilestone: Partial<Record<BookingOrderStage, number>> = {
  confirmed: 0,
  active: 1,
  editing: 2,
  delivered: 3,
  completed: 3,
};
type QuoteLineInput = { label: string; quantity: string; unitPrice: string };
type AllocationInput = {
  costumeId: string;
  size: string;
  quantity: string;
  receiveDate: string;
  returnDate: string;
};
type MemberInput = {
  _id?: string;
  name: string;
  gender: string;
  height: string;
  weight: string;
  contact: string;
  notes: string;
  pantsSize: string;
  shirtSize: string;
  costumeSizes: Array<{ costumeId: string; size: string }>;
};

const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh';
const methodLabels: Record<string, string> = {
  cash: 'Tiền mặt',
  bank_transfer: 'Chuyển khoản',
  other: 'Khác',
};
const money = (value: number) =>
  `${(Number.isFinite(value) ? value : 0).toLocaleString('vi-VN')} đ`;
const amountForDisplay = (value: number) => (Number.isFinite(value) ? value : 0);
const errorText = (error: unknown) =>
  (error as { response?: { data?: { message?: string } } }).response?.data?.message ||
  'Không thể cập nhật hồ sơ. Hãy tải lại rồi thử lại.';
const emptyPayments = {
  requiredDeposit: 0,
  totalReceived: 0,
  totalRefunded: 0,
  netReceived: 0,
  totalDue: 0,
  refundDue: 0,
  entries: [] as NonNullable<Workflow['payments']>['entries'],
};
const formatParts = (value: string | Date, options: Intl.DateTimeFormatOptions) => {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return {};
  return Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: VN_TIME_ZONE, ...options })
      .formatToParts(date)
      .filter((item) => item.type !== 'literal')
      .map((item) => [item.type, item.value]),
  ) as Record<string, string>;
};
const vnDateInput = (value: string | Date) => {
  const parts = formatParts(value, { year: 'numeric', month: '2-digit', day: '2-digit' });
  return parts.year ? `${parts.year}-${parts.month}-${parts.day}` : '';
};
const vnTimeInput = (value: string) => {
  const parts = formatParts(value, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return parts.hour ? `${parts.hour}:${parts.minute}` : '';
};
const dateAtVietnamMidnight = (value: string) => new Date(`${value}T00:00:00+07:00`).toISOString();
const validFutureSchedule = (date: string, start: string, end: string, location: string) => {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(start) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(end) ||
    !location.trim()
  )
    return false;
  const startMinutes = Number(start.slice(0, 2)) * 60 + Number(start.slice(3));
  const endMinutes = Number(end.slice(0, 2)) * 60 + Number(end.slice(3));
  return endMinutes > startMinutes && new Date(`${date}T${start}:00+07:00`).getTime() > Date.now();
};
const formatDateTime = (value?: string | Date) => {
  if (!value) return 'Chưa cập nhật';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString('vi-VN', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: VN_TIME_ZONE,
      })
    : 'Chưa cập nhật';
};
const formatDateOnly = (value?: string | Date) => {
  if (!value) return 'Chưa chốt';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString('vi-VN', { dateStyle: 'medium', timeZone: VN_TIME_ZONE })
    : 'Chưa chốt';
};
const formatIntakeDateTime = (value?: string | Date) => {
  if (!value) return 'Chưa cập nhật';
  const parts = formatParts(value, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return parts.year
    ? `${parts.day}/${parts.month}/${parts.year} · ${parts.hour}:${parts.minute}`
    : 'Chưa cập nhật';
};
const defaultMemberInput = (member?: WorkflowMember): MemberInput => ({
  ...(member?._id ? { _id: member._id } : {}),
  name: member?.name ?? '',
  gender: member?.gender ?? '',
  height: member?.height == null ? '' : String(member.height),
  weight: member?.weight == null ? '' : String(member.weight),
  contact: member?.contact ?? '',
  notes: member?.notes ?? '',
  pantsSize: member?.pantsSize ?? '',
  shirtSize: member?.shirtSize ?? '',
  costumeSizes: member?.costumeSizes.map((size) => ({ ...size })) ?? [],
});
const defaultAllocationRows = (members: WorkflowMember[], shootDate: string): AllocationInput[] => {
  const counts = new Map<string, { costumeId: string; size: string; quantity: number }>();
  for (const member of members) {
    for (const size of member.costumeSizes ?? []) {
      const key = `${size.costumeId}:${size.size}`;
      const row = counts.get(key) ?? { costumeId: size.costumeId, size: size.size, quantity: 0 };
      row.quantity += 1;
      counts.set(key, row);
    }
  }
  return [...counts.values()].map((row) => ({
    costumeId: row.costumeId,
    size: row.size,
    quantity: String(row.quantity),
    receiveDate: shootDate,
    returnDate: shootDate,
  }));
};
const splitLines = (value: string) =>
  value
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean);

function Field({
  label,
  children,
  className = '',
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const customer = useCustomerAppearance();
  const generatedId = useId();
  const child = isValidElement<{ id?: string }>(children) ? children : null;
  const controlId = child?.props.id || generatedId;
  return (
    <div
      className={
        customer
          ? `customer-order-field ${className}`
          : `block space-y-1.5 text-sm font-medium ${className}`
      }
    >
      <label htmlFor={controlId}>{label}</label>
      {child ? cloneElement(child, { id: controlId }) : children}
    </div>
  );
}

function PaymentInstructionsPanel({ instructions }: { instructions: PaymentInstructions }) {
  const customer = useCustomerAppearance();
  return (
    <div
      className={
        customer ? 'customer-order-inset' : 'mt-4 rounded-xl border bg-muted/30 p-4 text-sm'
      }
    >
      <h3 className={customer ? 'customer-order-title' : 'font-semibold'}>
        Hướng dẫn chuyển khoản
      </h3>
      <dl className="mt-3 grid gap-2 sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Ngân hàng</dt>
          <dd>{instructions.bankName}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Chủ tài khoản</dt>
          <dd>{instructions.accountName}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Số tài khoản</dt>
          <dd className="font-semibold">{instructions.accountNumber}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Nội dung chuyển khoản</dt>
          <dd className="break-words">{instructions.transferTemplate}</dd>
        </div>
      </dl>
    </div>
  );
}

export default function BookingWorkflowDetailPage() {
  const navigate = useNavigate();
  const now = useCurrentTime();
  const location = useLocation();
  const customer = useCustomerAppearance();
  const { id = '' } = useParams();
  const { user } = useAuth();
  const roles = user?.roles ?? [];
  const isAdmin = roles.includes(0) || roles.includes(1);
  const isClient = roles.includes(6);
  const isAccountant = !isAdmin && roles.includes(5);
  const isPhotographer = !isAdmin && !isClient && roles.includes(3);
  const canSeeFinancials = isAdmin || isClient || isAccountant;
  const photographerWorkspace = isPersonalPhotographer(user) && !canSeeFinancials && !customer;
  const [record, setRecord] = useState<BookingWorkflowDto | null>(null);
  const [adminTab, setAdminTab] = useState({ orderId: '', value: 'overview' });
  const [legacyBooking, setLegacyBooking] = useState<Booking | null>(null);
  const [allocationAvailability, setAllocationAvailability] = useState<AvailabilityResult | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [paymentRefreshError, setPaymentRefreshError] = useState('');
  const [reviewNote, setReviewNote] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [quoteLines, setQuoteLines] = useState<QuoteLineInput[]>([]);
  const [depositRequired, setDepositRequired] = useState('');
  const [quoteDate, setQuoteDate] = useState('');
  const [quoteStartTime, setQuoteStartTime] = useState('');
  const [quoteEndTime, setQuoteEndTime] = useState('');
  const [quoteLocation, setQuoteLocation] = useState('');
  const [deliveryDays, setDeliveryDays] = useState('14');
  const [editingTerms, setEditingTerms] = useState('');
  const [quoteTerms, setQuoteTerms] = useState('');
  const [paymentKind, setPaymentKind] = useState<'deposit' | 'balance' | 'refund'>('deposit');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('bank_transfer');
  const [paymentReference, setPaymentReference] = useState('');
  const [memberDraft, setMemberDraft] = useState<MemberInput[]>([]);
  const [memberError, setMemberError] = useState('');
  const [allocationRows, setAllocationRows] = useState<AllocationInput[]>([]);
  const [selectedPhotographerIds, setSelectedPhotographerIds] = useState<string[]>([]);
  const mutationKeys = useRef(new Map<string, string>());

  const load = useCallback(async () => {
    if (!id) {
      setError('Không tìm thấy mã hồ sơ.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const detail = await bookingWorkflowService.get(id);
      setRecord(detail);
      setReviewError('');
      if (isAdmin || isClient) {
        const legacy = await bookingService.get(id).catch(() => null);
        setLegacyBooking(legacy);
      } else {
        setLegacyBooking(null);
      }
    } catch (loadError) {
      setError(errorText(loadError));
    } finally {
      setLoading(false);
    }
  }, [id, isAdmin, isClient]);

  useEffect(() => {
    void load();
  }, [load]);

  const booking = record?.booking;
  const workflow = record?.workflow;
  const payments = workflow?.payments ?? null;
  const depositPayment = workflow?.depositPayment;
  useEffect(() => {
    const payment = depositPayment;
    if (!isClient || !payment || payment.status !== 'pending' || busy) return;
    let active = true,
      inFlight = false;
    const stopPolling = () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
    const refresh = async (final = false) => {
      if (!final && Date.now() >= Date.parse(payment.expiresAt)) {
        stopPolling();
        return;
      }
      if (!active || inFlight || document.visibilityState === 'hidden') return;
      inFlight = true;
      try {
        const updated = await bookingWorkflowService.get(id);
        if (active) {
          setPaymentRefreshError('');
          setRecord((current) =>
            current?.workflow.version === updated.workflow.version &&
            current.booking.status === updated.booking.status &&
            current.workflow.depositPayment?.status === updated.workflow.depositPayment?.status &&
            current.workflow.depositPayment?.amount === updated.workflow.depositPayment?.amount &&
            current.workflow.depositPayment?.expiresAt ===
              updated.workflow.depositPayment?.expiresAt &&
            current.workflow.depositPayment?.qrUrl === updated.workflow.depositPayment?.qrUrl
              ? current
              : updated,
          );
        }
      } catch {
        if (active)
          setPaymentRefreshError(
            Date.now() >= Date.parse(payment.expiresAt)
              ? 'Chưa cập nhật được trạng thái cuối. Hãy tải lại hồ sơ; bạn không cần chuyển khoản lần nữa.'
              : 'Chưa cập nhật được trạng thái thanh toán. Hệ thống sẽ thử lại; bạn không cần chuyển khoản lần nữa.',
          );
      } finally {
        inFlight = false;
      }
    };
    const timer = window.setInterval(() => {
      const expired = Date.now() >= Date.parse(payment.expiresAt);
      if (expired) stopPolling();
      void refresh(expired);
    }, 5000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [id, isClient, depositPayment, busy]);
  const totalQuote = workflow?.quote?.total ?? 0;
  const estimatedQuoteTotal = quoteLines.reduce((sum, line) => {
    const quantity = Number(line.quantity);
    const price = Number(line.unitPrice);
    return sum + (Number.isFinite(quantity) && Number.isFinite(price) ? quantity * price : 0);
  }, 0);
  const title =
    booking?.className?.trim() ||
    booking?.contactName?.trim() ||
    booking?.packageName ||
    'Hồ sơ dịch vụ';
  const ordersReturnTo = location.state?.ordersReturnTo;
  const staffReturnTo = location.state?.bookingOrdersReturnTo;
  const returningToClass =
    !isClient &&
    typeof staffReturnTo === 'string' &&
    /^\/customers\/[A-Za-z0-9_-]+$/.test(staffReturnTo);
  const backState = returningToClass
    ? { classListReturnTo: location.state?.classListReturnTo }
    : undefined;
  const backLabel = returningToClass ? '← Chi tiết lớp' : '← Quay lại danh sách';
  const backPath = isClient
    ? typeof ordersReturnTo === 'string' &&
      (ordersReturnTo === '/account/orders' || ordersReturnTo.startsWith('/account/orders?'))
      ? ordersReturnTo
      : '/account/orders?tab=bookings'
    : typeof staffReturnTo === 'string' &&
        (returningToClass ||
          staffReturnTo === '/' ||
          staffReturnTo.startsWith('/?') ||
          staffReturnTo === '/workflow-bookings' ||
          staffReturnTo.startsWith('/workflow-bookings?'))
      ? staffReturnTo
      : '/workflow-bookings';
  const effectivePayment = {
    ...emptyPayments,
    ...(payments ?? {}),
    refundDue: payments?.refundDue ?? 0,
  };
  const canEditMembers = !!(
    (isAdmin || isClient) &&
    workflow?.quote?.acceptedAt &&
    (booking?.packageAgreement
      ? workflow.lifecycle === 'confirmed'
      : !workflow.resources?.scheduleId) &&
    workflow.memberEntry?.opened !== true &&
    (booking?.packageAgreement
      ? workflow.lifecycle === 'confirmed'
      : ['awaiting_deposit', 'ready_to_confirm'].includes(workflow.lifecycle))
  );
  const isPaymentEntryAvailable = isAdmin || isAccountant;
  const availablePaymentKinds: Array<'deposit' | 'balance' | 'refund'> = [];
  if (isPaymentEntryAvailable && workflow?.quote?.acceptedAt) {
    if (
      workflow.lifecycle === 'awaiting_deposit' &&
      effectivePayment.netReceived < effectivePayment.requiredDeposit
    )
      availablePaymentKinds.push('deposit');
    if (workflow.resources?.scheduleId && effectivePayment.totalDue > 0)
      availablePaymentKinds.push('balance');
    if (effectivePayment.refundDue > 0) availablePaymentKinds.push('refund');
  }
  const selectedPaymentKind = availablePaymentKinds.includes(paymentKind)
    ? paymentKind
    : (availablePaymentKinds[0] ?? 'deposit');
  const canQuote = !!(
    isAdmin &&
    !booking?.packageAgreement &&
    booking?.status === 'approved' &&
    !workflow?.quote?.acceptedAt &&
    !workflow?.payments?.entries.length
  );

  useEffect(() => {
    if (!booking || !workflow) return;
    const proposedSchedule = workflow.quote?.proposedSchedule;
    const currentSchedule = workflow.resources?.scheduleDetails;
    const defaultDate = vnDateInput(
      currentSchedule?.shootDate ?? proposedSchedule?.shootDate ?? booking.startAt,
    );
    const defaultStart =
      currentSchedule?.startTime ?? proposedSchedule?.startTime ?? vnTimeInput(booking.startAt);
    const defaultEnd =
      currentSchedule?.endTime ?? proposedSchedule?.endTime ?? vnTimeInput(booking.endAt);
    const defaultLocation =
      currentSchedule?.location ?? proposedSchedule?.location ?? booking.location;
    setQuoteLines(
      workflow.quote?.lines.map((line) => ({
        label: line.label,
        quantity: String(line.quantity),
        unitPrice: String(line.unitPrice),
      })) ?? [
        {
          label: `Gói ${booking.packageName}`,
          quantity: String(booking.members),
          unitPrice: String(booking.pricePerMember ?? legacyBooking?.pricePerMember ?? 0),
        },
      ],
    );
    setDepositRequired(workflow.quote ? String(workflow.quote.depositRequired) : '');
    setQuoteDate(defaultDate);
    setQuoteStartTime(defaultStart);
    setQuoteEndTime(defaultEnd);
    setQuoteLocation(defaultLocation);
    setDeliveryDays(String(workflow.quote?.delivery.targetDays ?? 14));
    setEditingTerms(workflow.quote?.editingTerms.join('\n') ?? '');
    setQuoteTerms(workflow.quote?.terms.join('\n') ?? '');
    setMemberDraft(workflow.members.map(defaultMemberInput));
    setSelectedPhotographerIds(
      workflow.resources?.photographers.length
        ? workflow.resources.photographers
        : workflow.assignedPhotographer
          ? [
              workflow.assignedPhotographer._id,
              ...(workflow.assignedSupportPhotographers ?? []).map((row) => row._id),
            ]
          : [],
    );
    setAllocationRows(
      workflow.resources?.costumes.map((item) => ({
        costumeId: item.costumeId,
        size: item.size,
        quantity: String(item.quantity),
        receiveDate: vnDateInput(item.receiveDate),
        returnDate: vnDateInput(item.returnDate),
      })) ?? defaultAllocationRows(workflow.members, defaultDate),
    );
  }, [booking, workflow, legacyBooking]);

  const getMutationKey = (signature: string) => {
    const existing = mutationKeys.current.get(signature);
    if (existing) return existing;
    const created = createWorkflowRequestId();
    mutationKeys.current.set(signature, created);
    return created;
  };

  const runAction = async (action: BookingWorkflowAction, data: Record<string, unknown> = {}) => {
    if (!id || !workflow) return null;
    setBusy(action);
    setError('');
    const signature = `${id}:${action}:${JSON.stringify(data)}`;
    try {
      const updated = await bookingWorkflowService.act(
        id,
        workflow.version,
        action,
        data,
        getMutationKey(signature),
      );
      setRecord(updated);
      mutationKeys.current.delete(signature);
      return updated;
    } catch (actionError) {
      const message = errorText(actionError);
      setError(message);
      toast.error(message);
      return null;
    } finally {
      setBusy('');
    }
  };

  const submitReview = async (status: 'approved' | 'rejected') => {
    if (!reviewNote.trim() && !(booking?.packageAgreement && status === 'approved')) {
      const message =
        status === 'rejected'
          ? 'Nhập lý do từ chối để phản hồi cho khách.'
          : 'Nhập nội dung phản hồi cho khách trước khi duyệt yêu cầu.';
      setReviewError(message);
      toast.error(message);
      return;
    }
    setBusy('review');
    setError('');
    setReviewError('');
    try {
      await bookingService.review(
        id,
        status,
        reviewNote.trim() || 'Đã kiểm tra gói, lịch và ekip.',
      );
      toast.success('Đã gửi phản hồi cho khách.');
      await load();
    } catch (reviewError) {
      const message = errorText(reviewError);
      setReviewError(message);
      toast.error(message);
    } finally {
      setBusy('');
    }
  };

  const submitQuote = async () => {
    if (!workflow) return;
    const lines = quoteLines.map((line) => ({
      label: line.label.trim(),
      quantity: Number(line.quantity),
      unitPrice: Number(line.unitPrice),
    }));
    if (
      lines.some(
        (line) =>
          !line.label ||
          !Number.isInteger(line.quantity) ||
          line.quantity < 1 ||
          !Number.isSafeInteger(line.unitPrice) ||
          line.unitPrice < 0,
      )
    ) {
      setError('Kiểm tra tên dịch vụ, số lượng và đơn giá trong từng dòng báo giá.');
      return;
    }
    if (
      !validFutureSchedule(quoteDate, quoteStartTime, quoteEndTime, quoteLocation) ||
      !Number.isInteger(Number(deliveryDays)) ||
      Number(deliveryDays) < 1 ||
      Number(deliveryDays) > 365 ||
      !Number.isSafeInteger(Number(depositRequired)) ||
      Number(depositRequired) < 1 ||
      Number(depositRequired) > estimatedQuoteTotal
    ) {
      setError('Báo giá cần có tiền cọc hợp lệ, ngày, giờ và địa điểm chụp.');
      return;
    }
    await runAction('quote.propose', {
      quote: {
        lines,
        depositRequired: Number(depositRequired),
        proposedSchedule: {
          shootDate: dateAtVietnamMidnight(quoteDate),
          startTime: quoteStartTime,
          endTime: quoteEndTime,
          location: quoteLocation.trim(),
        },
        delivery: { targetDays: Number(deliveryDays) },
        editingTerms: splitLines(editingTerms),
        terms: splitLines(quoteTerms),
      },
    });
  };

  const submitMemberEdits = async () => {
    if (!workflow || !booking) return;
    setMemberError('');
    const valid = memberDraft.every((member) => member.name.trim());
    if (!valid || memberDraft.length > booking.members) {
      setMemberError(
        `Mỗi thành viên cần có họ tên và danh sách không vượt quá ${booking.members} người.`,
      );
      return;
    }
    const members: EditableWorkflowMember[] = memberDraft.map((member) => ({
      ...(member._id ? { _id: member._id } : {}),
      name: member.name.trim(),
      notes: member.notes.trim(),
      pantsSize: member.pantsSize.trim(),
      shirtSize: member.shirtSize.trim(),
      ...(member.gender ? { gender: member.gender } : {}),
      ...(member.height ? { height: Number(member.height) } : {}),
      ...(member.weight ? { weight: Number(member.weight) } : {}),
      ...(member.contact.trim() ? { contact: member.contact.trim() } : {}),
      costumeSizes: member.costumeSizes,
    }));
    setBusy('members');
    const signature = `${id}:members:${JSON.stringify(members)}`;
    try {
      if (
        members.some(
          (member) =>
            (member.height !== undefined &&
              (!Number.isFinite(member.height) || member.height < 1 || member.height > 250)) ||
            (member.weight !== undefined &&
              (!Number.isFinite(member.weight) || member.weight < 1 || member.weight > 500)),
        )
      ) {
        setMemberError('Kiểm tra chiều cao và cân nặng của từng thành viên.');
        return;
      }
      const updated = await bookingWorkflowService.updateMembers(
        id,
        workflow.version,
        members,
        getMutationKey(signature),
      );
      setRecord(updated);
      mutationKeys.current.delete(signature);
      toast.success('Đã lưu danh sách thành viên.');
    } catch (saveError) {
      setMemberError(errorText(saveError));
    } finally {
      setBusy('');
    }
  };

  const recordPayment = async () => {
    if (!Number.isSafeInteger(Number(paymentAmount)) || Number(paymentAmount) < 1) {
      setError('Nhập số tiền nguyên dương bằng đồng Việt Nam.');
      return;
    }
    const updated = await runAction('payment.record', {
      kind: selectedPaymentKind,
      amount: Number(paymentAmount),
      method: paymentMethod,
      ...(paymentReference.trim() ? { reference: paymentReference.trim() } : {}),
    });
    if (updated) {
      setPaymentAmount('');
      setPaymentReference('');
    }
  };

  const submitProgress = async (status: 'shooting' | 'editing') => {
    await runAction('progress.update', { status });
  };

  const submitAllocation = async () => {
    if (!workflow?.quote) return;
    if (!workflow.assignedPhotographer || (!canPrepareCostumes && !allocationReady)) {
      setError('Gắn thợ phụ trách và kiểm tra lịch trống hiện tại trước khi xác nhận.');
      return;
    }
    const costumes = allocationRows
      .filter((row) => row.costumeId && row.size)
      .map((row) => ({
        costumeId: row.costumeId,
        size: row.size,
        quantity: Number(row.quantity),
        receiveDate: row.receiveDate,
        returnDate: row.returnDate,
      }));
    const shootDate = vnDateInput(workflow.quote.proposedSchedule.shootDate);
    if (
      !selectedPhotographerIds.length ||
      allocationRows.some(
        (row) =>
          (row.costumeId || row.size || row.quantity) &&
          (!row.costumeId ||
            !row.size ||
            !Number.isInteger(Number(row.quantity)) ||
            Number(row.quantity) < 1 ||
            !row.receiveDate ||
            !row.returnDate ||
            row.receiveDate > row.returnDate ||
            row.receiveDate > shootDate ||
            row.returnDate < shootDate),
      )
    ) {
      setError('Chọn ít nhất một thợ chụp và hoàn thiện từng dòng phân bổ trang phục.');
      return;
    }
    await runAction(canPrepareCostumes ? 'resources.costumes' : 'resources.confirm', {
      schedule: {
        ...workflow.quote.proposedSchedule,
        photographerIds: selectedPhotographerIds,
      },
      costumes,
    });
  };

  const updateMember = (index: number, patch: Partial<MemberInput>) => {
    setMemberDraft((current) =>
      current.map((member, row) => (row === index ? { ...member, ...patch } : member)),
    );
  };
  const setMemberCostumeSize = (index: number, costumeId: string, size: string) => {
    const member = memberDraft[index];
    if (!member) return;
    const costumeSizes = member.costumeSizes.filter((item) => item.costumeId !== costumeId);
    if (size) costumeSizes.push({ costumeId, size });
    updateMember(index, { costumeSizes });
  };
  const updateAllocation = (index: number, patch: Partial<AllocationInput>) => {
    setAllocationRows((current) =>
      current.map((row, rowIndex) =>
        rowIndex === index
          ? {
              ...row,
              ...patch,
              ...(patch.costumeId && patch.costumeId !== row.costumeId ? { size: '' } : {}),
            }
          : row,
      ),
    );
  };

  const timeline = useMemo(
    () =>
      [
        ...(legacyBooking?.events ?? []).map((event) => ({
          action: 'booking',
          message: event.message,
          at: event.at,
        })),
        ...(workflow?.events ?? []),
      ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()),
    [legacyBooking?.events, workflow?.events],
  );

  const DetailContainer = customer ? 'section' : 'main';
  if (loading && !(photographerWorkspace && booking?._id === id))
    return (
      <DetailContainer
        className={customer ? 'customer-orders customer-orders--detail' : 'mx-auto max-w-5xl p-6'}
        role="status"
      >
        Đang tải hồ sơ dịch vụ…
      </DetailContainer>
    );
  if (!record || !booking || !workflow)
    return (
      <DetailContainer
        className={
          customer ? 'customer-orders customer-orders--detail' : 'mx-auto max-w-5xl space-y-4 p-6'
        }
      >
        <Link
          className={customer ? 'customer-back-link' : 'app-back-link text-primary'}
          to={backPath}
          state={backState}
        >
          {backLabel}
        </Link>
        <p
          role="alert"
          className={
            customer
              ? 'customer-order-error'
              : 'rounded-xl border border-destructive/30 p-4 text-destructive'
          }
        >
          {error || 'Không tải được hồ sơ dịch vụ.'}
        </p>
        <Button variant="outline" onClick={() => void load()}>
          Thử lại
        </Button>
      </DetailContainer>
    );

  const allocationWindow = workflow.quote
    ? photographerWindow(workflow.quote.proposedSchedule)
    : null;
  const allocationReady =
    !!allocationWindow &&
    allocationAvailability?.key ===
      availabilityKey(
        allocationWindow.startAt,
        allocationWindow.endAt,
        booking._id,
        workflow.version,
      ) &&
    selectedPhotographerIds.every((id) =>
      allocationAvailability.rows.some((row) => row._id === id && row.status === 'available'),
    );
  const quoteAccepted = !!workflow.quote?.acceptedAt;
  const quoteCanBeAccepted =
    isClient && booking.status === 'approved' && !!workflow.quote && !quoteAccepted;
  const canConfirmResources =
    isAdmin &&
    !booking.packageAgreement &&
    quoteAccepted &&
    !workflow.resources?.scheduleId &&
    effectivePayment.netReceived >= (workflow.quote?.depositRequired ?? Number.POSITIVE_INFINITY) &&
    ['awaiting_deposit', 'ready_to_confirm'].includes(workflow.lifecycle);
  const canPrepareCostumes =
    isAdmin &&
    !!booking.packageAgreement &&
    workflow.lifecycle === 'confirmed' &&
    !!workflow.resources?.scheduleId &&
    workflow.allowedCostumes.length > 0;
  const canUpdateProgress =
    (isAdmin || (isPhotographer && workflow.resources?.photographers.includes(user?._id ?? ''))) &&
    !!workflow.resources?.scheduleId;
  const nextProgress =
    workflow.lifecycle === 'confirmed'
      ? 'shooting'
      : workflow.lifecycle === 'shooting'
        ? 'editing'
        : workflow.lifecycle === 'revision_requested'
          ? 'editing'
          : workflow.lifecycle === 'editing'
            ? 'delivered'
            : null;
  const quoteLinesExist = quoteLines.length > 0;
  const scheduleReleased = workflow.lifecycle === 'cancelled';

  if (isClient && new URLSearchParams(location.search).get('payment') === 'deposit') {
    const total = workflow.quote?.total ?? booking.packageAgreement?.total ?? 0;
    const deposit =
      workflow.quote?.depositRequired ?? booking.packageAgreement?.depositRequired ?? 0;
    const schedule = workflow.resources?.scheduleDetails || workflow.quote?.proposedSchedule;
    const paid = !!workflow.resources?.scheduleId && effectivePayment.netReceived >= deposit;
    return (
      <DepositCheckout
        service="yearbook"
        orderId={booking._id}
        title={booking.packageName}
        description={[booking.className, `${booking.members} thành viên`]
          .filter(Boolean)
          .join(' · ')}
        fields={[
          [
            workflow.resources?.scheduleId ? 'Ngày chụp' : 'Ngày chụp dự kiến',
            formatDateOnly(schedule?.shootDate || booking.startAt),
          ],
          [
            'Khung giờ',
            schedule?.startTime
              ? `${schedule.startTime}–${schedule.endTime || ''}`
              : `${vnTimeInput(booking.startAt)}–${vnTimeInput(booking.endAt)}`,
          ],
          ['Địa điểm', schedule?.location || booking.location],
          ['Người liên hệ', booking.contactName || booking.className || 'Đại diện lớp'],
        ]}
        total={total}
        totalLabel="Tổng giá gói"
        deposit={deposit}
        depositNote={
          booking.packageAgreement
            ? `Cọc trước ${booking.packageAgreement.depositPercent}% · Được trừ vào giá gói`
            : 'Tiền cọc theo báo giá đã lưu'
        }
        remaining={Math.max(0, total - deposit)}
        remainingNote="Thanh toán theo tiến độ trong hồ sơ đơn."
        confirmation={
          paid
            ? 'Lịch chụp đã được xác nhận. Theo dõi tiến độ trong hồ sơ đơn.'
            : booking.packageAgreement
              ? 'Lịch chụp được xác nhận khi hệ thống nhận đủ cọc trong hạn.'
              : 'Tiền cọc được ghi nhận tự động. Studio chốt lịch theo hồ sơ đơn.'
        }
        payment={workflow.depositPayment}
        deadline={workflow.packageReservation?.expiresAt}
        state={
          ['cancelled', 'rejected'].includes(booking.status) || scheduleReleased
            ? 'cancelled'
            : paid
              ? 'paid'
              : undefined
        }
        backTo={`/account/bookings/${id}`}
        backLabel="Quay lại thông tin đơn"
        backState={{ ordersReturnTo: backPath }}
        profileTo={`/account/bookings/${id}`}
        profileState={{ ordersReturnTo: backPath }}
        restartTo="/account/bookings/new"
        onRestart={
          user
            ? () => {
                const bookingDraft = bookingDraftFromOrder(record, user._id);
                writeBookingDraft(bookingDraft);
                navigate('/account/bookings/new', { state: { bookingDraft } });
              }
            : undefined
        }
        error={error || paymentRefreshError}
        loading={!!busy}
        onReload={() => void load()}
      />
    );
  }

  if (
    customer &&
    isClient &&
    booking.status === 'pending' &&
    workflow.lifecycle === 'intake' &&
    !workflow.quote
  ) {
    const sameDay =
      vnDateInput(booking.startAt) && vnDateInput(booking.startAt) === vnDateInput(booking.endAt);
    const requestedTime = sameDay
      ? `${formatIntakeDateTime(booking.startAt)}–${vnTimeInput(booking.endAt)}`
      : `${formatIntakeDateTime(booking.startAt)} – ${formatIntakeDateTime(booking.endAt)}`;
    return (
      <CustomerBookingIntake
        record={record!}
        title={title}
        assignedPhotographerName={workflow.assignedPhotographer?.name}
        assignedSupportPhotographerNames={workflow.assignedSupportPhotographers?.map(
          (row) => row.name,
        )}
        sentAt={legacyBooking?.createdAt || workflow.createdAt}
        requestedTime={requestedTime}
        note={booking.note || legacyBooking?.note}
        reviewNote={booking.reviewNote || legacyBooking?.reviewNote}
        formatDateTime={formatIntakeDateTime}
        backPath={backPath}
        error={error}
        busy={busy !== ''}
        onReload={() => void load()}
      />
    );
  }

  const adminWorkspace = isAdmin && !isClient && !customer;

  const crewPanel = (
    <>
      <BookingPhotographer
        record={record!}
        admin={isAdmin}
        busy={busy !== ''}
        onAssign={(photographerIds) => runAction('photographer.assign', { photographerIds })}
      >
        {workflow.resources?.scheduleId &&
          (isAdmin || isClient || isPhotographer) &&
          workflow.resources.costumes.length > 0 && (
            <div className="border-t pt-3">
              <h3 className="text-sm font-semibold">
                {scheduleReleased ? 'Trang phục đã giải phóng' : 'Trang phục đã giữ'}
              </h3>
              <ul className="mt-2 space-y-2 text-sm">
                {workflow.resources.costumes.map((item, index) => (
                  <li key={`${item.costumeId}-${item.size}-${index}`}>
                    {workflow.allowedCostumes.find(
                      (costume) => costume.costumeId === item.costumeId,
                    )?.name ?? `Trang phục ${item.costumeId.slice(-6)}`}{' '}
                    · cỡ {item.size} · {item.quantity} bộ · nhận {formatDateOnly(item.receiveDate)}{' '}
                    · trả {formatDateOnly(item.returnDate)}
                  </li>
                ))}
              </ul>
            </div>
          )}
      </BookingPhotographer>
    </>
  );

  const depositPanel = (
    <>
      {canSeeFinancials &&
        booking.status === 'approved' &&
        workflow.depositPayment &&
        (isClient ? (
          <section className="customer-order-surface">
            <Button asChild>
              <Link
                to={`/account/bookings/${id}?payment=deposit`}
                state={{ ordersReturnTo: backPath }}
              >
                {workflow.depositPayment.status === 'pending'
                  ? 'Thanh toán tiền cọc'
                  : 'Xem thanh toán cọc'}
              </Link>
            </Button>
          </section>
        ) : (
          <DepositPaymentPanel payment={workflow.depositPayment} />
        ))}
      {paymentRefreshError && (
        <p role="status" className="customer-order-notice">
          {paymentRefreshError}
        </p>
      )}
    </>
  );

  const photographerSchedule = (
    <>
      {isPhotographer && !workflow.resources?.scheduleId && workflow.proposedSchedule && (
        <section className="space-y-2 rounded-2xl border p-5">
          <h2 className="font-semibold">Lịch dự kiến studio</h2>
          <p>
            {formatDateOnly(workflow.proposedSchedule.shootDate)} ·{' '}
            {workflow.proposedSchedule.startTime}–{workflow.proposedSchedule.endTime}
          </p>
          <p>{workflow.proposedSchedule.location}</p>
          <p className="text-sm text-muted-foreground">
            Lịch dự kiến chưa giữ giờ; admin sẽ kiểm tra lại khi xác nhận.
          </p>
        </section>
      )}
    </>
  );

  const setupPanel = (
    <>
      {(isAdmin || isClient) && (
        <BookingCostumeDetails
          booking={booking}
          admin={isAdmin && !workflow.resources?.scheduleId}
          onReleased={load}
        />
      )}

      {isAdmin && booking.status === 'pending' && (
        <section
          className={customer ? 'customer-order-surface' : 'space-y-3 rounded-2xl border p-5'}
        >
          <div>
            <h2 className={customer ? 'customer-section-title' : 'font-semibold'}>
              Xét duyệt yêu cầu ban đầu
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {booking.packageAgreement
                ? 'Chọn đủ ekip trước khi duyệt. Hệ thống giữ tạm đúng lịch khách chọn; đủ cọc sẽ tự xác nhận lịch.'
                : 'Duyệt chỉ mở bước báo giá; thao tác này chưa xác nhận lịch và chưa thu tiền.'}
            </p>
          </div>
          <Field label="Phản hồi cho khách">
            <Textarea
              maxLength={2000}
              rows={3}
              value={reviewNote}
              onChange={(event) => {
                setReviewNote(event.target.value);
                setReviewError('');
              }}
            />
          </Field>
          {(reviewError || (!booking.packageAgreement && !reviewNote.trim())) && (
            <p
              id="booking-review-feedback"
              role={reviewError ? 'alert' : undefined}
              className={`text-sm ${reviewError ? 'text-destructive' : 'text-muted-foreground'}`}
            >
              {reviewError || 'Nhập nội dung phản hồi cho khách trước khi duyệt yêu cầu.'}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy !== ''}
              aria-describedby={
                reviewError || (!booking.packageAgreement && !reviewNote.trim())
                  ? 'booking-review-feedback'
                  : undefined
              }
              onClick={() => void submitReview('approved')}
            >
              {booking.packageAgreement ? 'Duyệt và giữ lịch tạm' : 'Duyệt yêu cầu'}
            </Button>
            <Button
              variant="outline"
              disabled={busy !== ''}
              onClick={() => void submitReview('rejected')}
            >
              Từ chối
            </Button>
          </div>
        </section>
      )}

      {legacyBooking?.reviewNote && (
        <section className={customer ? 'customer-order-surface' : 'rounded-2xl border p-5'}>
          <h2 className={customer ? 'customer-section-title' : 'font-semibold'}>
            Phản hồi ban đầu của studio
          </h2>
          <p className="mt-2 whitespace-pre-wrap text-sm">{legacyBooking.reviewNote}</p>
        </section>
      )}

      {booking.packageAgreement && !workflow.quote && (
        <section
          className={customer ? 'customer-order-surface' : 'space-y-3 rounded-2xl border p-5'}
        >
          <h2 className={customer ? 'customer-section-title' : 'font-semibold'}>
            Thông tin gói khách đã xác nhận
          </h2>
          <p>
            <CustomerPrice amount={booking.packageAgreement.total} label="Tổng tiền gói:" />
          </p>
          <p>
            <CustomerPrice
              amount={booking.packageAgreement.depositRequired}
              label={`Tiền cọc ${booking.packageAgreement.depositPercent}%:`}
            />
          </p>
          <p>
            Giữ lịch {booking.packageAgreement.holdHours} giờ sau khi duyệt, tối đa đến giờ chụp.
          </p>
          <p>
            Khách đồng ý lúc {formatDateTime(booking.packageAgreement.acceptedAt)}. Giá và lịch
            không được sửa trực tiếp.
          </p>
        </section>
      )}
      {workflow.packageReservation?.status === 'held' && (
        <section
          role="status"
          className={customer ? 'customer-order-notice' : 'rounded-xl border p-5'}
        >
          <h2 className="font-semibold">Đang giữ lịch tạm, chờ đặt cọc</h2>
          <p>
            Hạn ghi nhận đủ cọc: {formatDateTime(workflow.packageReservation.expiresAt)}. Đủ cọc sẽ
            tự chốt lịch; hết hạn chưa đủ cọc thì tự hủy và giải phóng ekip.
          </p>
        </section>
      )}
      {canQuote && (
        <section
          className={
            customer ? 'customer-order-surface' : 'space-y-5 rounded-2xl border p-5 sm:p-6'
          }
        >
          <div>
            <h2 className={customer ? 'customer-section-title' : 'text-lg font-semibold'}>
              Lập báo giá và đề xuất lịch
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Khách sẽ cần đồng ý đúng phiên bản này trước khi studio ghi nhận cọc hoặc giữ nguồn
              lực.
            </p>
          </div>
          <div className="space-y-3">
            {quoteLines.map((line, index) => (
              <div
                key={index}
                className={
                  customer
                    ? 'customer-order-summary customer-order-inset'
                    : 'grid gap-2 rounded-xl border p-3 sm:grid-cols-[minmax(0,1fr)_7rem_9rem_auto] sm:items-end'
                }
              >
                <Field label={`Dịch vụ ${index + 1}`}>
                  <Input
                    maxLength={160}
                    value={line.label}
                    onChange={(event) =>
                      setQuoteLines((current) =>
                        current.map((row, rowIndex) =>
                          rowIndex === index ? { ...row, label: event.target.value } : row,
                        ),
                      )
                    }
                  />
                </Field>
                <Field label="Số lượng">
                  <Input
                    type="number"
                    min={1}
                    max={10000}
                    value={line.quantity}
                    onChange={(event) =>
                      setQuoteLines((current) =>
                        current.map((row, rowIndex) =>
                          rowIndex === index ? { ...row, quantity: event.target.value } : row,
                        ),
                      )
                    }
                  />
                </Field>
                <Field label="Đơn giá (đ) ">
                  <Input
                    type="number"
                    min={0}
                    step={1}
                    value={line.unitPrice}
                    onChange={(event) =>
                      setQuoteLines((current) =>
                        current.map((row, rowIndex) =>
                          rowIndex === index ? { ...row, unitPrice: event.target.value } : row,
                        ),
                      )
                    }
                  />
                </Field>
                <Button
                  type="button"
                  variant="outline"
                  disabled={quoteLines.length <= 1}
                  onClick={() =>
                    setQuoteLines((current) => current.filter((_, rowIndex) => rowIndex !== index))
                  }
                >
                  Bỏ dòng
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setQuoteLines((current) => [
                  ...current,
                  { label: '', quantity: '1', unitPrice: '0' },
                ])
              }
            >
              Thêm dòng dịch vụ
            </Button>
          </div>
          <div
            className={
              customer
                ? 'customer-order-summary customer-order-summary--four customer-order-inset'
                : 'grid gap-4 rounded-xl border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-4'
            }
          >
            <Field label="Tiền đặt cọc (đ)">
              <Input
                type="number"
                min={1}
                step={1}
                value={depositRequired}
                onChange={(event) => setDepositRequired(event.target.value)}
              />
            </Field>
            <Field label="Ngày chụp">
              <Input
                type="date"
                value={quoteDate}
                onChange={(event) => setQuoteDate(event.target.value)}
              />
            </Field>
            <Field label="Bắt đầu">
              <Input
                type="time"
                value={quoteStartTime}
                onChange={(event) => setQuoteStartTime(event.target.value)}
              />
            </Field>
            <Field label="Kết thúc">
              <Input
                type="time"
                value={quoteEndTime}
                onChange={(event) => setQuoteEndTime(event.target.value)}
              />
            </Field>
            <Field
              label="Địa điểm"
              className={customer ? 'customer-order-span-full' : 'sm:col-span-2'}
            >
              <Input
                maxLength={300}
                value={quoteLocation}
                onChange={(event) => setQuoteLocation(event.target.value)}
              />
            </Field>
            <Field label="Bàn giao sau (ngày)">
              <Input
                type="number"
                min={1}
                max={365}
                value={deliveryDays}
                onChange={(event) => setDeliveryDays(event.target.value)}
              />
            </Field>
            <div
              className={
                customer
                  ? 'customer-order-span-full'
                  : 'flex items-end justify-between sm:col-span-2 lg:col-span-4'
              }
            >
              <span className="text-sm text-muted-foreground">Tổng báo giá</span>
              <strong className="text-xl">
                {customer ? (
                  <CustomerPrice amount={amountForDisplay(estimatedQuoteTotal)} />
                ) : (
                  money(estimatedQuoteTotal)
                )}
              </strong>
            </div>
          </div>
          <div className={customer ? 'customer-order-summary' : 'grid gap-4 md:grid-cols-2'}>
            <Field label="Nội dung hậu kỳ, mỗi dòng một điều khoản">
              <Textarea
                rows={4}
                maxLength={5000}
                value={editingTerms}
                onChange={(event) => setEditingTerms(event.target.value)}
                placeholder="Chọn ảnh, chỉnh màu, số vòng chỉnh sửa…"
              />
            </Field>
            <Field label="Điều khoản dịch vụ, mỗi dòng một điều khoản">
              <Textarea
                rows={4}
                maxLength={5000}
                value={quoteTerms}
                onChange={(event) => setQuoteTerms(event.target.value)}
                placeholder="Phạm vi công việc, thời hạn, lưu ý…"
              />
            </Field>
          </div>
          <Button
            disabled={busy !== '' || !quoteLinesExist || !estimatedQuoteTotal}
            onClick={() => void submitQuote()}
          >
            {workflow.quote ? 'Gửi phiên bản báo giá mới' : 'Gửi báo giá cho khách'}
          </Button>
        </section>
      )}

      {workflow.quote && (
        <section
          className={
            customer ? 'customer-order-surface' : 'space-y-4 rounded-2xl border p-5 sm:p-6'
          }
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className={customer ? 'customer-section-title' : 'text-lg font-semibold'}>
                {booking.packageAgreement
                  ? 'Thông tin gói đã xác nhận'
                  : `Báo giá phiên bản ${workflow.quote.version}`}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {workflow.quote.acceptedAt
                  ? `Khách đồng ý ${formatDateTime(workflow.quote.acceptedAt)}`
                  : 'Đang chờ khách xem xét'}
              </p>
            </div>
            <span
              className={customer ? 'customer-status' : 'rounded-full bg-muted px-3 py-1 text-sm'}
            >
              {workflow.quote.acceptedAt ? 'Đã được khách đồng ý' : 'Chưa được đồng ý'}
            </span>
          </div>
          <div
            className={customer ? 'customer-order-table-wrap' : 'overflow-x-auto rounded-xl border'}
          >
            <table
              role={customer ? 'table' : undefined}
              aria-label={customer ? 'Chi tiết báo giá' : undefined}
              className={
                customer ? 'customer-order-table' : 'w-full min-w-[32rem] text-left text-sm'
              }
            >
              <thead
                role={customer ? 'rowgroup' : undefined}
                className={customer ? undefined : 'bg-muted/50'}
              >
                <tr role={customer ? 'row' : undefined}>
                  <th role={customer ? 'columnheader' : undefined} className="p-3">
                    Nội dung
                  </th>
                  <th role={customer ? 'columnheader' : undefined} className="p-3 text-right">
                    Số lượng
                  </th>
                  <th role={customer ? 'columnheader' : undefined} className="p-3 text-right">
                    Đơn giá
                  </th>
                  <th role={customer ? 'columnheader' : undefined} className="p-3 text-right">
                    Thành tiền
                  </th>
                </tr>
              </thead>
              <tbody role={customer ? 'rowgroup' : undefined}>
                {workflow.quote.lines.map((line, index) => (
                  <tr
                    key={`${line.label}-${index}`}
                    role={customer ? 'row' : undefined}
                    className="border-t"
                  >
                    <td
                      role={customer ? 'cell' : undefined}
                      data-label={customer ? 'Nội dung' : undefined}
                      className="p-3"
                    >
                      {line.label}
                    </td>
                    <td
                      role={customer ? 'cell' : undefined}
                      data-label={customer ? 'Số lượng' : undefined}
                      className="p-3 text-right"
                    >
                      {line.quantity}
                    </td>
                    <td
                      role={customer ? 'cell' : undefined}
                      data-label={customer ? 'Đơn giá' : undefined}
                      className="p-3 text-right"
                    >
                      {customer ? (
                        <CustomerPrice amount={amountForDisplay(line.unitPrice)} />
                      ) : (
                        money(line.unitPrice)
                      )}
                    </td>
                    <td
                      role={customer ? 'cell' : undefined}
                      data-label={customer ? 'Thành tiền' : undefined}
                      className="p-3 text-right"
                    >
                      {customer ? (
                        <CustomerPrice amount={amountForDisplay(line.quantity * line.unitPrice)} />
                      ) : (
                        money(line.quantity * line.unitPrice)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot
                role={customer ? 'rowgroup' : undefined}
                className={customer ? undefined : 'border-t bg-muted/20'}
              >
                <tr role={customer ? 'row' : undefined}>
                  <th
                    role={customer ? 'rowheader' : undefined}
                    colSpan={3}
                    className="p-3 text-right"
                  >
                    Tổng cộng
                  </th>
                  <th role={customer ? 'cell' : undefined} className="p-3 text-right">
                    {customer ? (
                      <CustomerPrice amount={amountForDisplay(totalQuote)} emphasis="total" />
                    ) : (
                      money(totalQuote)
                    )}
                  </th>
                </tr>
              </tfoot>
            </table>
          </div>
          <div
            className={
              customer
                ? 'customer-order-summary customer-order-summary--four'
                : 'grid gap-3 sm:grid-cols-2 lg:grid-cols-4'
            }
          >
            <div className={customer ? 'customer-order-inset' : 'rounded-xl bg-muted/30 p-3'}>
              <p className={customer ? 'customer-caption' : 'text-xs text-muted-foreground'}>
                Tiền cọc cần ghi nhận
              </p>
              <p className="mt-1 font-semibold">
                {customer ? (
                  <CustomerPrice amount={amountForDisplay(workflow.quote.depositRequired)} />
                ) : (
                  money(workflow.quote.depositRequired)
                )}
              </p>
            </div>
            <div className={customer ? 'customer-order-inset' : 'rounded-xl bg-muted/30 p-3'}>
              <p className={customer ? 'customer-caption' : 'text-xs text-muted-foreground'}>
                Ngày chụp
              </p>
              <p className="mt-1 font-semibold">
                {formatDateOnly(workflow.quote.proposedSchedule.shootDate)}
              </p>
            </div>
            <div className={customer ? 'customer-order-inset' : 'rounded-xl bg-muted/30 p-3'}>
              <p className={customer ? 'customer-caption' : 'text-xs text-muted-foreground'}>
                Thời gian
              </p>
              <p className="mt-1 font-semibold">
                {workflow.quote.proposedSchedule.startTime} –{' '}
                {workflow.quote.proposedSchedule.endTime}
              </p>
            </div>
            <div className={customer ? 'customer-order-inset' : 'rounded-xl bg-muted/30 p-3'}>
              <p className={customer ? 'customer-caption' : 'text-xs text-muted-foreground'}>
                Bàn giao dự kiến
              </p>
              <p className="mt-1 font-semibold">
                {workflow.quote.delivery.targetDays} ngày (
                {formatDateOnly(workflow.quote.delivery.targetDate)})
              </p>
            </div>
          </div>
          <p className="text-sm">
            <span className="text-muted-foreground">Địa điểm: </span>
            {workflow.quote.proposedSchedule.location}
          </p>
          {!!workflow.quote.editingTerms.length && (
            <div>
              <h3 className={customer ? 'customer-order-title' : 'text-sm font-semibold'}>
                Nội dung hậu kỳ
              </h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {workflow.quote.editingTerms.map((term, index) => (
                  <li key={index}>{term}</li>
                ))}
              </ul>
            </div>
          )}
          {!!workflow.quote.terms.length && (
            <div>
              <h3 className={customer ? 'customer-order-title' : 'text-sm font-semibold'}>
                Điều khoản
              </h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {workflow.quote.terms.map((term, index) => (
                  <li key={index}>{term}</li>
                ))}
              </ul>
            </div>
          )}
          {quoteCanBeAccepted && (
            <div
              className={
                customer
                  ? 'customer-order-inset'
                  : 'rounded-xl border border-primary/20 bg-primary/5 p-4'
              }
            >
              <p className="text-sm">
                Khi đồng ý, bạn xác nhận báo giá phiên bản {workflow.quote.version}, tiền cọc và
                lịch đề xuất. Studio sẽ chỉ giữ lịch sau khi ghi nhận đủ tiền cọc và xác nhận nhân
                sự, trang phục.
              </p>
              <Button
                className="mt-3"
                disabled={busy !== ''}
                onClick={() => void runAction('quote.accept')}
              >
                Tôi đồng ý báo giá phiên bản {workflow.quote?.version}
              </Button>
            </div>
          )}
          {isClient &&
            workflow.quote.acceptedAt &&
            workflow.lifecycle === 'accepted' &&
            effectivePayment.totalDue > 0 && (
              <p
                className={
                  customer ? 'customer-order-notice' : 'rounded-xl bg-amber-500/10 p-3 text-sm'
                }
              >
                Bạn đã xác nhận ảnh trong bản bàn giao đạt yêu cầu. Hồ sơ sẽ hoàn tất sau khi kế
                toán đối chiếu đủ số tiền còn lại (
                {customer ? (
                  <CustomerPrice amount={amountForDisplay(effectivePayment.totalDue)} />
                ) : (
                  money(effectivePayment.totalDue)
                )}
                ).
              </p>
            )}
          {canSeeFinancials &&
            !workflow.depositPayment &&
            workflow.quote.paymentInstructions &&
            workflow.paymentReady &&
            workflow.packageReservation?.status !== 'expired' && (
              <PaymentInstructionsPanel instructions={workflow.quote.paymentInstructions} />
            )}
          {canSeeFinancials && !workflow.depositPayment && !workflow.paymentReady && (
            <p
              className={
                customer ? 'customer-order-notice' : 'rounded-xl bg-amber-500/10 p-3 text-sm'
              }
            >
              Studio chưa cấu hình hướng dẫn chuyển khoản. Hãy liên hệ studio để nhận thông tin
              thanh toán.
            </p>
          )}
          {canSeeFinancials && workflow.quoteHistory.length > 0 && (
            <details className={customer ? 'customer-order-surface' : 'rounded-xl border p-4'}>
              <summary className="cursor-pointer text-sm font-semibold">
                Các phiên bản báo giá trước
              </summary>
              <ul className="mt-3 space-y-2 text-sm">
                {workflow.quoteHistory.map((old) => (
                  <li
                    key={old.version}
                    className="flex flex-wrap justify-between gap-2 border-t pt-2"
                  >
                    <span>
                      Phiên bản {old.version}
                      {old.acceptedAt ? ` · Được đồng ý ${formatDateTime(old.acceptedAt)}` : ''}
                    </span>
                    <span>
                      {customer ? (
                        <CustomerPrice amount={amountForDisplay(old.total)} />
                      ) : (
                        money(old.total)
                      )}{' '}
                      · Cọc{' '}
                      {customer ? (
                        <CustomerPrice amount={amountForDisplay(old.depositRequired)} />
                      ) : (
                        money(old.depositRequired)
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}
    </>
  );

  const paymentsPanel = (
    <>
      {canSeeFinancials && workflow.quote && (
        <section
          className={
            customer ? 'customer-order-surface' : 'space-y-4 rounded-2xl border p-5 sm:p-6'
          }
        >
          <div>
            <h2 className={customer ? 'customer-section-title' : 'text-lg font-semibold'}>
              Thanh toán và đối soát
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {workflow.depositPayment
                ? 'Các khoản chuyển khoản được SePay tự ghi nhận; Admin/Kế toán xử lý tiền mặt và đối soát ngoại lệ.'
                : 'Các khoản dưới đây do Admin hoặc Kế toán ghi nhận sau khi kiểm tra giao dịch thực tế.'}
            </p>
          </div>
          {customer ? (
            <CustomerPriceBreakdown
              items={[
                {
                  label: 'Cọc cần có',
                  value: (
                    <CustomerPrice amount={amountForDisplay(effectivePayment.requiredDeposit)} />
                  ),
                },
                {
                  label: 'Đã thu',
                  value: (
                    <CustomerPrice amount={amountForDisplay(effectivePayment.totalReceived)} />
                  ),
                },
                {
                  label: 'Đã hoàn',
                  value: (
                    <CustomerPrice amount={amountForDisplay(effectivePayment.totalRefunded)} />
                  ),
                },
                {
                  label: effectivePayment.refundDue > 0 ? 'Cần hoàn' : 'Còn thu',
                  value: (
                    <CustomerPrice
                      amount={amountForDisplay(
                        effectivePayment.refundDue > 0
                          ? effectivePayment.refundDue
                          : effectivePayment.totalDue,
                      )}
                      emphasis="total"
                    />
                  ),
                },
              ]}
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">Cọc cần có</p>
                <p className="mt-1 font-semibold">{money(effectivePayment.requiredDeposit)}</p>
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">Đã thu</p>
                <p className="mt-1 font-semibold">{money(effectivePayment.totalReceived)}</p>
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">Đã hoàn</p>
                <p className="mt-1 font-semibold">{money(effectivePayment.totalRefunded)}</p>
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">
                  {effectivePayment.refundDue > 0 ? 'Cần hoàn' : 'Còn thu'}
                </p>
                <p className="mt-1 font-semibold">
                  {money(
                    effectivePayment.refundDue > 0
                      ? effectivePayment.refundDue
                      : effectivePayment.totalDue,
                  )}
                </p>
              </div>
            </div>
          )}
          {isAccountant && (
            <p className="text-sm text-muted-foreground">
              Kế toán chỉ xem và ghi nhận khoản thu, cọc, thanh toán còn lại hoặc hoàn tiền trong hồ
              sơ này.
            </p>
          )}
          {effectivePayment.entries.length > 0 ? (
            <div
              className={
                customer ? 'customer-order-table-wrap' : 'overflow-x-auto rounded-xl border'
              }
            >
              <table
                role={customer ? 'table' : undefined}
                aria-label={customer ? 'Lịch sử thanh toán' : undefined}
                className={
                  customer ? 'customer-order-table' : 'w-full min-w-[34rem] text-left text-sm'
                }
              >
                <thead
                  role={customer ? 'rowgroup' : undefined}
                  className={customer ? undefined : 'bg-muted/50'}
                >
                  <tr role={customer ? 'row' : undefined}>
                    <th role={customer ? 'columnheader' : undefined} className="p-3">
                      Loại
                    </th>
                    <th role={customer ? 'columnheader' : undefined} className="p-3">
                      Ngày
                    </th>
                    <th role={customer ? 'columnheader' : undefined} className="p-3">
                      Cách thức
                    </th>
                    <th role={customer ? 'columnheader' : undefined} className="p-3">
                      Mã tham chiếu
                    </th>
                    <th role={customer ? 'columnheader' : undefined} className="p-3 text-right">
                      Số tiền
                    </th>
                  </tr>
                </thead>
                <tbody role={customer ? 'rowgroup' : undefined}>
                  {effectivePayment.entries.map((entry) => (
                    <tr key={entry._id} role={customer ? 'row' : undefined} className="border-t">
                      <td
                        role={customer ? 'cell' : undefined}
                        data-label={customer ? 'Loại' : undefined}
                        className="p-3"
                      >
                        {entry.kind === 'deposit'
                          ? 'Đặt cọc'
                          : entry.kind === 'refund'
                            ? 'Hoàn tiền'
                            : 'Thanh toán còn lại'}
                      </td>
                      <td
                        role={customer ? 'cell' : undefined}
                        data-label={customer ? 'Ngày' : undefined}
                        className="p-3"
                      >
                        {formatDateTime(entry.receivedAt)}
                      </td>
                      <td
                        role={customer ? 'cell' : undefined}
                        data-label={customer ? 'Cách thức' : undefined}
                        className="p-3"
                      >
                        {methodLabels[entry.method] ?? entry.method}
                        {entry.source === 'sepay' && ' · SePay tự động'}
                      </td>
                      <td
                        role={customer ? 'cell' : undefined}
                        data-label={customer ? 'Mã tham chiếu' : undefined}
                        className="p-3"
                      >
                        {entry.reference || '—'}
                      </td>
                      <td
                        role={customer ? 'cell' : undefined}
                        data-label={customer ? 'Số tiền' : undefined}
                        className="p-3 text-right"
                      >
                        {customer ? (
                          <CustomerPrice amount={amountForDisplay(entry.amount)} />
                        ) : (
                          money(entry.amount)
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p
              className={
                customer
                  ? 'customer-order-inset'
                  : 'rounded-xl border p-4 text-sm text-muted-foreground'
              }
            >
              Chưa có khoản thanh toán nào được ghi nhận.
            </p>
          )}
          {isPaymentEntryAvailable && availablePaymentKinds.length > 0 && (
            <div
              className={
                customer
                  ? 'customer-order-summary customer-order-summary--four customer-order-inset'
                  : 'grid gap-3 rounded-xl border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-4'
              }
            >
              <Field label="Loại giao dịch">
                <OrderSelect
                  className="min-h-11 w-full rounded-lg border bg-background px-3"
                  value={selectedPaymentKind}
                  onChange={(event) => setPaymentKind(event.target.value as typeof paymentKind)}
                >
                  {availablePaymentKinds.map((kind) => (
                    <option key={kind} value={kind}>
                      {kind === 'deposit'
                        ? 'Đặt cọc'
                        : kind === 'balance'
                          ? 'Thanh toán còn lại'
                          : 'Hoàn tiền'}
                    </option>
                  ))}
                </OrderSelect>
              </Field>
              <Field label="Số tiền (đ)">
                <Input
                  type="number"
                  min={1}
                  step={1}
                  value={paymentAmount}
                  onChange={(event) => setPaymentAmount(event.target.value)}
                />
              </Field>
              <Field label="Phương thức">
                <OrderSelect
                  className="min-h-11 w-full rounded-lg border bg-background px-3"
                  value={paymentMethod}
                  onChange={(event) => setPaymentMethod(event.target.value)}
                >
                  <option
                    value="bank_transfer"
                    disabled={selectedPaymentKind === 'deposit' && !!workflow.depositPayment}
                  >
                    Chuyển khoản
                  </option>
                  <option value="cash">Tiền mặt</option>
                  <option value="other">Khác</option>
                </OrderSelect>
              </Field>
              <Field label="Mã giao dịch / ghi chú">
                <Input
                  maxLength={160}
                  value={paymentReference}
                  onChange={(event) => setPaymentReference(event.target.value)}
                />
              </Field>
              <div
                className={customer ? 'customer-order-span-full' : 'sm:col-span-2 lg:col-span-4'}
              >
                <Button
                  disabled={
                    busy !== '' ||
                    !paymentAmount ||
                    (selectedPaymentKind === 'deposit' &&
                      !!workflow.depositPayment &&
                      paymentMethod === 'bank_transfer')
                  }
                  onClick={() => void recordPayment()}
                >
                  Ghi nhận giao dịch
                </Button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );

  const studentsPanel = (
    <>
      {(adminWorkspace ||
        ((isAdmin || isClient) &&
          quoteAccepted &&
          (booking.packageAgreement
            ? workflow.lifecycle === 'confirmed'
            : !workflow.resources?.scheduleId))) && (
        <section
          className={
            customer ? 'customer-order-surface' : 'space-y-4 rounded-2xl border p-5 sm:p-6'
          }
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className={customer ? 'customer-section-title' : 'text-lg font-semibold'}>
                Thông tin thành viên lớp
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Đã khai báo {workflow.members.length} / {booking.members} thành viên. Danh sách chỉ
                hiển thị trong hồ sơ có quyền.
              </p>
            </div>
            <span
              className={customer ? 'customer-status' : 'rounded-full bg-muted px-3 py-1 text-sm'}
            >
              {adminWorkspace
                ? bookingOrderStatusLabel(
                    booking.status,
                    workflow.lifecycle,
                    workflow.orderStage,
                    workflow.shootWindow,
                    now,
                  )
                : booking.packageAgreement
                  ? 'Đã chốt lịch'
                  : 'Chưa giữ lịch'}
            </span>
          </div>
          {canEditMembers && (
            <div
              className={
                customer
                  ? 'customer-order-inset customer-order-stack'
                  : 'space-y-4 rounded-xl border bg-muted/10 p-4'
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className={customer ? 'customer-order-title' : 'font-semibold'}>
                    Chỉnh sửa danh sách
                  </h3>
                  <p className={customer ? 'customer-caption' : 'text-xs text-muted-foreground'}>
                    {booking.packageAgreement
                      ? 'Hoàn thiện danh sách trước buổi chụp.'
                      : 'Lưu danh sách trước khi studio xác nhận lịch.'}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={memberDraft.length >= booking.members}
                  onClick={() => setMemberDraft((current) => [...current, defaultMemberInput()])}
                >
                  Thêm thành viên
                </Button>
              </div>
              {memberDraft.length === 0 && (
                <p
                  className={
                    customer
                      ? 'customer-order-inset'
                      : 'rounded-lg border p-3 text-sm text-muted-foreground'
                  }
                >
                  Chưa có thành viên. Chọn “Thêm thành viên” để nhập thông tin trong bảng.
                </p>
              )}
              {memberDraft.length > 0 && (
                <div
                  className="booking-members-table-wrap"
                  role="region"
                  aria-label="Bảng thông tin thành viên lớp"
                  tabIndex={0}
                >
                  <table className="booking-members-table">
                    <caption className="sr-only">
                      Danh sách thành viên lớp — chỉnh sửa trực tiếp trong bảng
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">STT</th>
                        <th scope="col">Họ tên</th>
                        <th scope="col">Giới tính</th>
                        <th scope="col">Số liên hệ</th>
                        <th scope="col">Chiều cao (cm)</th>
                        <th scope="col">Cân nặng (kg)</th>
                        <th scope="col">Size quần</th>
                        <th scope="col">Size áo</th>
                        {workflow.allowedCostumes.map((costume) => (
                          <th scope="col" key={costume.costumeId}>
                            Size · {costume.name}
                          </th>
                        ))}
                        <th scope="col">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {memberDraft.map((member, index) => (
                        <tr key={member._id ?? `new-${index}`}>
                          <th scope="row">{index + 1}</th>
                          <td>
                            <Input
                              aria-label={`Họ tên học sinh ${index + 1}`}
                              maxLength={100}
                              value={member.name}
                              onChange={(event) =>
                                updateMember(index, { name: event.target.value })
                              }
                            />
                          </td>
                          <td>
                            <OrderSelect
                              aria-label={`Giới tính học sinh ${index + 1}`}
                              className="min-h-11 w-full rounded-lg border bg-background px-3"
                              value={member.gender}
                              onChange={(event) =>
                                updateMember(index, { gender: event.target.value })
                              }
                            >
                              <option value="">Chưa khai báo</option>
                              <option value="male">Nam</option>
                              <option value="female">Nữ</option>
                              <option value="other">Khác</option>
                            </OrderSelect>
                          </td>
                          <td>
                            <Input
                              aria-label={`Số liên hệ học sinh ${index + 1}`}
                              maxLength={80}
                              value={member.contact}
                              onChange={(event) =>
                                updateMember(index, { contact: event.target.value })
                              }
                            />
                          </td>
                          <td>
                            <Input
                              aria-label={`Chiều cao (cm) học sinh ${index + 1}`}
                              type="number"
                              min={1}
                              max={250}
                              value={member.height}
                              onChange={(event) =>
                                updateMember(index, { height: event.target.value })
                              }
                            />
                          </td>
                          <td>
                            <Input
                              aria-label={`Cân nặng (kg) học sinh ${index + 1}`}
                              type="number"
                              min={1}
                              max={500}
                              value={member.weight}
                              onChange={(event) =>
                                updateMember(index, { weight: event.target.value })
                              }
                            />
                          </td>
                          <td>
                            <Input
                              aria-label={`Size quần học sinh ${index + 1}`}
                              maxLength={20}
                              value={member.pantsSize}
                              onChange={(event) =>
                                updateMember(index, { pantsSize: event.target.value })
                              }
                            />
                          </td>
                          <td>
                            <Input
                              aria-label={`Size áo học sinh ${index + 1}`}
                              maxLength={20}
                              value={member.shirtSize}
                              onChange={(event) =>
                                updateMember(index, { shirtSize: event.target.value })
                              }
                            />
                          </td>
                          {workflow.allowedCostumes.map((costume) => (
                            <td key={costume.costumeId}>
                              <OrderSelect
                                aria-label={`Size · ${costume.name} học sinh ${index + 1}`}
                                className="min-h-11 w-full rounded-lg border bg-background px-3"
                                value={
                                  member.costumeSizes.find(
                                    (item) => item.costumeId === costume.costumeId,
                                  )?.size ?? ''
                                }
                                onChange={(event) =>
                                  setMemberCostumeSize(index, costume.costumeId, event.target.value)
                                }
                              >
                                <option value="">Chưa chọn</option>
                                {costume.sizes.map((size) => (
                                  <option key={size} value={size}>
                                    {size}
                                  </option>
                                ))}
                              </OrderSelect>
                            </td>
                          ))}

                          <td>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`Xóa học sinh ${index + 1}`}
                              onClick={() =>
                                setMemberDraft((current) =>
                                  current.filter((_, row) => row !== index),
                                )
                              }
                            >
                              Xóa
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {memberError && (
                <p
                  role="alert"
                  className={customer ? 'customer-order-error' : 'text-sm text-destructive'}
                >
                  {memberError}
                </p>
              )}
              <Button disabled={busy !== ''} onClick={() => void submitMemberEdits()}>
                Lưu danh sách thành viên
              </Button>
            </div>
          )}
          {!canEditMembers && workflow.members.length === 0 && adminWorkspace && (
            <p className="text-sm text-muted-foreground">Chưa có thông tin học sinh.</p>
          )}
          {!canEditMembers && workflow.members.length > 0 && (
            <div
              className="booking-members-table-wrap"
              role="region"
              aria-label="Bảng thông tin thành viên lớp"
              tabIndex={0}
            >
              <table className="booking-members-table">
                <caption className="sr-only">Danh sách thành viên lớp đã lưu</caption>
                <thead>
                  <tr>
                    <th scope="col">STT</th>
                    <th scope="col">Họ tên</th>
                    <th scope="col">Giới tính</th>
                    <th scope="col">Số liên hệ</th>
                    <th scope="col">Chiều cao (cm)</th>
                    <th scope="col">Cân nặng (kg)</th>
                    <th scope="col">Size quần</th>
                    <th scope="col">Size áo</th>
                    {adminWorkspace && <th scope="col">Ghi chú</th>}
                    {workflow.allowedCostumes.map((costume) => (
                      <th scope="col" key={costume.costumeId}>
                        Size · {costume.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {workflow.members.map((member, index) => (
                    <tr key={member._id}>
                      <th scope="row">{index + 1}</th>
                      <td>{member.name}</td>
                      <td>
                        {member.gender === 'male'
                          ? 'Nam'
                          : member.gender === 'female'
                            ? 'Nữ'
                            : member.gender === 'other'
                              ? 'Khác'
                              : 'Chưa khai báo'}
                      </td>
                      <td>{member.contact || '—'}</td>
                      <td>{member.height ?? '—'}</td>
                      <td>{member.weight ?? '—'}</td>
                      <td>{member.pantsSize || '—'}</td>
                      <td>{member.shirtSize || '—'}</td>
                      {adminWorkspace && <td>{member.notes || '—'}</td>}
                      {workflow.allowedCostumes.map((costume) => (
                        <td key={costume.costumeId}>
                          {member.costumeSizes.find((size) => size.costumeId === costume.costumeId)
                            ?.size || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  );

  const resourcesPanel = (
    <>
      {isAdmin && (canConfirmResources || canPrepareCostumes) && workflow.quote && (
        <section
          className={
            customer ? 'customer-order-surface' : 'space-y-4 rounded-2xl border p-5 sm:p-6'
          }
        >
          <div>
            <h2 className={customer ? 'customer-section-title' : 'text-lg font-semibold'}>
              {canPrepareCostumes
                ? 'Chuẩn bị trang phục cho buổi chụp'
                : 'Xác nhận lịch và phân bổ nguồn lực'}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {canPrepareCostumes
                ? 'Lịch đã chốt. Phân bổ trang phục trong gói theo size, số lượng và ngày nhận/trả; hệ thống kiểm tra tồn kho trước khi lưu.'
                : 'Lịch lấy theo báo giá khách đã đồng ý. Chọn thợ chụp đang hoạt động và khai báo số lượng trang phục theo từng size.'}
            </p>
          </div>
          <div
            className={
              customer
                ? 'customer-order-summary customer-order-inset'
                : 'grid gap-3 rounded-xl bg-muted/30 p-4 text-sm sm:grid-cols-2'
            }
          >
            <p>
              <span className="text-muted-foreground">Ngày chụp: </span>
              {formatDateOnly(workflow.quote.proposedSchedule.shootDate)}
            </p>
            <p>
              <span className="text-muted-foreground">Thời gian: </span>
              {workflow.quote.proposedSchedule.startTime} –{' '}
              {workflow.quote.proposedSchedule.endTime}
            </p>
            <p className={customer ? 'customer-order-span-full' : 'sm:col-span-2'}>
              <span className="text-muted-foreground">Địa điểm: </span>
              {workflow.quote.proposedSchedule.location}
            </p>
            <p>
              <span className="text-muted-foreground">Tiền cọc đã nhận: </span>
              {customer ? (
                <CustomerPrice amount={amountForDisplay(effectivePayment.netReceived)} />
              ) : (
                money(effectivePayment.netReceived)
              )}{' '}
              /{' '}
              {customer ? (
                <CustomerPrice amount={amountForDisplay(workflow.quote.depositRequired)} />
              ) : (
                money(workflow.quote.depositRequired)
              )}
            </p>
            <p>
              <span className="text-muted-foreground">Thành viên đã khai báo: </span>
              {workflow.members.length} / {booking.members}
            </p>
          </div>
          {!canPrepareCostumes && workflow.members.length !== booking.members && (
            <p
              className={
                customer ? 'customer-order-notice' : 'rounded-lg bg-amber-500/10 p-3 text-sm'
              }
            >
              Cần đủ hồ sơ của {booking.members} thành viên trước khi xác nhận.
            </p>
          )}
          {!workflow.assignedPhotographer && (
            <p className="text-sm text-destructive">
              Gắn thợ phụ trách ở đầu hồ sơ trước khi xác nhận lịch.
            </p>
          )}
          {!canPrepareCostumes && (
            <PhotographerAvailabilityPicker
              {...photographerWindow(workflow.quote.proposedSchedule)}
              bookingId={booking._id}
              version={workflow.version}
              selected={selectedPhotographerIds}
              onChange={setSelectedPhotographerIds}
              primaryId={workflow.assignedPhotographer?._id}
              multiple
              onLoaded={setAllocationAvailability}
            />
          )}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className={customer ? 'customer-order-title' : 'font-medium'}>
                  Trang phục theo size và số lượng
                </h3>
                <p className={customer ? 'customer-caption' : 'text-xs text-muted-foreground'}>
                  Chọn mẫu thực tế, rồi khai báo size, số lượng và ngày nhận/trả cho lớp.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={!workflow.allowedCostumes.length}
                onClick={() =>
                  setAllocationRows((current) => [
                    ...current,
                    {
                      costumeId: '',
                      size: '',
                      quantity: '1',
                      receiveDate: vnDateInput(workflow.quote!.proposedSchedule.shootDate),
                      returnDate: vnDateInput(workflow.quote!.proposedSchedule.shootDate),
                    },
                  ])
                }
              >
                Thêm dòng phân bổ
              </Button>
            </div>
            {allocationRows.map((row, index) => {
              const selected = workflow.allowedCostumes.find(
                (item) => item.costumeId === row.costumeId,
              );
              return (
                <div
                  key={index}
                  className={
                    customer
                      ? 'customer-order-summary customer-order-inset'
                      : 'grid gap-2 rounded-xl border p-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end'
                  }
                >
                  <Field
                    label="Trang phục"
                    className={customer ? 'customer-order-span-full' : 'lg:col-span-2'}
                  >
                    <OrderSelect
                      className="min-h-11 w-full rounded-lg border bg-background px-3"
                      value={row.costumeId}
                      onChange={(event) =>
                        updateAllocation(index, { costumeId: event.target.value })
                      }
                    >
                      <option value="">Chọn sản phẩm kho</option>
                      {workflow.allowedCostumes.map((item) => (
                        <option key={item.costumeId} value={item.costumeId}>
                          {item.name}
                        </option>
                      ))}
                    </OrderSelect>
                  </Field>
                  <Field label="Size">
                    <OrderSelect
                      className="min-h-11 w-full rounded-lg border bg-background px-3"
                      value={row.size}
                      disabled={!selected}
                      onChange={(event) => updateAllocation(index, { size: event.target.value })}
                    >
                      <option value="">Chọn size</option>
                      {selected?.sizes.map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </OrderSelect>
                  </Field>
                  <Field label="Số lượng">
                    <Input
                      type="number"
                      min={1}
                      max={10000}
                      value={row.quantity}
                      onChange={(event) =>
                        updateAllocation(index, { quantity: event.target.value })
                      }
                    />
                  </Field>
                  <Field label="Ngày nhận">
                    <Input
                      type="date"
                      value={row.receiveDate}
                      onChange={(event) =>
                        updateAllocation(index, { receiveDate: event.target.value })
                      }
                    />
                  </Field>
                  <Field label="Ngày trả">
                    <Input
                      type="date"
                      value={row.returnDate}
                      onChange={(event) =>
                        updateAllocation(index, { returnDate: event.target.value })
                      }
                    />
                  </Field>
                  <div
                    className={
                      customer ? 'customer-order-span-full' : 'sm:col-span-2 lg:col-span-6'
                    }
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setAllocationRows((current) =>
                          current.filter((_, rowIndex) => rowIndex !== index),
                        )
                      }
                    >
                      Xóa dòng phân bổ
                    </Button>
                  </div>
                </div>
              );
            })}
            {workflow.allowedCostumes.length === 0 && (
              <p
                className={
                  customer
                    ? 'customer-order-inset'
                    : 'rounded-lg border p-3 text-sm text-muted-foreground'
                }
              >
                Gói chưa khai báo loại trang phục. Nếu lớp cần trang phục, hãy cập nhật gói hoặc tư
                vấn trước khi xác nhận.
              </p>
            )}
          </div>
          <Button
            disabled={
              busy !== '' ||
              (!canPrepareCostumes && workflow.members.length !== booking.members) ||
              !workflow.assignedPhotographer ||
              (!canPrepareCostumes && !allocationReady) ||
              !selectedPhotographerIds.length ||
              !effectivePayment.netReceived ||
              effectivePayment.netReceived < workflow.quote.depositRequired
            }
            onClick={() => void submitAllocation()}
          >
            {canPrepareCostumes ? 'Kiểm tra tồn kho và lưu phân bổ' : 'Kiểm tra và giữ lịch'}
          </Button>
        </section>
      )}
    </>
  );

  const progressUpdate =
    canUpdateProgress && (nextProgress === 'shooting' || nextProgress === 'editing')
      ? nextProgress
      : null;
  const missingMembers =
    progressUpdate === 'shooting' &&
    !!workflow.packageReservation &&
    workflow.members.length !== booking.members;
  const progressButton = progressUpdate && (
    <Button
      disabled={busy !== '' || missingMembers}
      onClick={() => void submitProgress(progressUpdate)}
    >
      {progressUpdate === 'shooting' ? 'Bắt đầu buổi chụp' : 'Chuyển sang hậu kỳ'}
    </Button>
  );
  const deliveryPath = `${customer ? '/account/bookings' : '/workflow-bookings'}/${id}/delivery`;
  const deliveryState = photographerWorkspace ? { bookingOrdersReturnTo: backPath } : undefined;
  const deliveryPanel = (
    <>
      {(isClient || isAdmin || isPhotographer) && workflow.progress && (
        <section
          className={
            customer ? 'customer-order-surface' : 'space-y-4 rounded-2xl border p-5 sm:p-6'
          }
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className={customer ? 'customer-section-title' : 'text-lg font-semibold'}>
                Bàn giao ảnh
              </h2>
            </div>
            {workflow.progress.deliveryVersion > 0 && (
              <span
                className={customer ? 'customer-status' : 'rounded-full bg-muted px-3 py-1 text-sm'}
              >
                Bản bàn giao {workflow.progress.deliveryVersion}
              </span>
            )}
          </div>
          <div className="space-y-2">
            <Button asChild>
              <Link to={deliveryPath} state={deliveryState}>
                Xem ảnh bàn giao
              </Link>
            </Button>
            <p className="text-sm text-muted-foreground">
              Chọn ảnh, xem ảnh đã chỉnh và theo dõi phản hồi trong cùng một màn.
            </p>
          </div>
          {workflow.progress.deliveredAt && (
            <p className="text-sm">
              Cập nhật bàn giao lúc {formatDateTime(workflow.progress.deliveredAt)}
            </p>
          )}
          {progressUpdate && (
            <div
              className={
                customer
                  ? 'customer-order-inset customer-order-stack'
                  : 'space-y-3 rounded-xl border bg-muted/10 p-4'
              }
            >
              <h3 className={customer ? 'customer-order-title' : 'font-medium'}>
                Cập nhật tiến độ
              </h3>
              {missingMembers && (
                <p className="text-sm text-muted-foreground">
                  Cần đủ danh sách thành viên trước khi bắt đầu buổi chụp.
                </p>
              )}
              {progressButton}
            </div>
          )}
          {isClient && workflow.lifecycle === 'accepted' && effectivePayment.totalDue > 0 && (
            <p
              className={
                customer ? 'customer-order-notice' : 'rounded-lg bg-amber-500/10 p-3 text-sm'
              }
            >
              Đã lưu xác nhận ảnh đạt yêu cầu. Studio sẽ hoàn tất hồ sơ khi đối chiếu xong khoản còn
              thu{' '}
              {customer ? (
                <CustomerPrice amount={amountForDisplay(effectivePayment.totalDue)} />
              ) : (
                money(effectivePayment.totalDue)
              )}
              .
            </p>
          )}
          {isClient && workflow.lifecycle === 'completed' && (
            <p
              className={
                customer ? 'customer-order-notice' : 'rounded-lg bg-emerald-600/10 p-3 text-sm'
              }
            >
              Ảnh bàn giao đã được xác nhận đạt yêu cầu và các khoản tiền đã đối soát. Dịch vụ đã
              hoàn tất.
            </p>
          )}
          {isAdmin && workflow.deliveryHistory.length > 0 && (
            <details className={customer ? 'customer-order-surface' : 'rounded-xl border p-4'}>
              <summary className="cursor-pointer text-sm font-semibold">
                Lịch sử bàn giao theo phiên bản
              </summary>
              <ul className="mt-3 space-y-2 text-sm">
                {workflow.deliveryHistory.map((entry) => (
                  <li
                    key={entry.version}
                    className="flex flex-wrap justify-between gap-2 border-t pt-2"
                  >
                    <span>
                      Phiên bản {entry.version} · {formatDateTime(entry.deliveredAt)}
                    </span>
                    <Link
                      className={customer ? 'customer-link' : 'text-primary underline'}
                      to={`/workflow-bookings/${id}/delivery?version=${entry.version}`}
                    >
                      Xem ảnh
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {(isAdmin || isPhotographer) && workflow.progress.revisionRequests.length > 0 && (
            <div>
              <h3 className={customer ? 'customer-order-title' : 'text-sm font-semibold'}>
                Yêu cầu chỉnh sửa
              </h3>
              <ul className="mt-2 space-y-2">
                {workflow.progress.revisionRequests.map((revision) => (
                  <li
                    key={revision._id}
                    className={
                      customer ? 'customer-order-inset' : 'rounded-lg bg-muted/30 p-3 text-sm'
                    }
                  >
                    <p>{revision.note}</p>
                    <p
                      className={
                        customer ? 'customer-caption mt-1' : 'mt-1 text-xs text-muted-foreground'
                      }
                    >
                      Gửi {formatDateTime(revision.at)}
                      {revision.deliveryVersion
                        ? ` · Bản bàn giao ${revision.deliveryVersion}`
                        : ''}
                      {revision.resolvedAt
                        ? ` · Đã xử lý ${formatDateTime(revision.resolvedAt)}`
                        : ' · Đang xử lý'}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {workflow.feedback && (isClient || isAdmin) && (
        <section className={customer ? 'customer-order-surface' : 'rounded-2xl border p-5'}>
          <h2 className={customer ? 'customer-section-title' : 'font-semibold'}>Đánh giá đã gửi</h2>
          <p className="mt-1">{workflow.feedback.rating} / 5 sao</p>
          {workflow.feedback.comment && (
            <p className="mt-2 whitespace-pre-wrap text-sm">{workflow.feedback.comment}</p>
          )}
        </section>
      )}
    </>
  );

  const historyPanel = (
    <>
      {!isClient && (
        <section
          className={
            customer ? 'customer-order-surface' : 'space-y-3 rounded-2xl border p-5 sm:p-6'
          }
        >
          <div>
            <h2 className={customer ? 'customer-section-title' : 'text-lg font-semibold'}>
              Lịch sử xử lý
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Các cập nhật hiển thị theo thời gian Việt Nam.
            </p>
          </div>
          {timeline.length ? (
            <ol className="space-y-3">
              {timeline.map((event, index) => (
                <li
                  key={`${event.action}-${event.at}-${index}`}
                  className={
                    customer ? 'customer-order-timeline-item' : 'border-l-2 border-primary/30 pl-4'
                  }
                >
                  <time className={customer ? 'customer-caption' : 'text-xs text-muted-foreground'}>
                    {formatDateTime(event.at)}
                  </time>
                  <p className="mt-1 text-sm">{event.message}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p
              className={
                customer
                  ? 'customer-order-inset'
                  : 'rounded-lg border p-4 text-sm text-muted-foreground'
              }
            >
              Chưa có cập nhật trong quy trình.
            </p>
          )}
        </section>
      )}
    </>
  );

  if (photographerWorkspace) {
    const stage = getBookingOrderStage(
      booking.status,
      workflow.lifecycle,
      workflow.orderStage,
      workflow.shootWindow,
      now,
    );
    const confirmed = workflow.resources?.scheduleDetails;
    const proposed = workflow.proposedSchedule ?? workflow.quote?.proposedSchedule;
    const shoot = confirmed ?? proposed;
    const terminal = stage === 'cancelled' || stage === 'rejected';
    const deadline = workflow.quote?.delivery?.targetDate;
    const link = workflow.progress && !terminal && (
      <Button asChild>
        <Link to={deliveryPath} state={deliveryState}>
          Xem ảnh bàn giao
        </Link>
      </Button>
    );
    const task = terminal
      ? { title: bookingOrderStageLabels[stage] }
      : progressUpdate
        ? {
            title: progressUpdate === 'shooting' ? 'Thực hiện buổi chụp' : 'Cập nhật hậu kỳ',
            detail: missingMembers
              ? 'Cần đủ danh sách thành viên để bắt đầu buổi chụp.'
              : undefined,
            action: progressButton,
          }
        : stage === 'editing' && workflow.progress
          ? {
              title: 'Bàn giao ảnh',
              detail: deadline ? `Hạn bàn giao · ${formatDateOnly(deadline)}` : undefined,
              action: link,
            }
          : {
              title:
                stage === 'completed'
                  ? 'Hồ sơ đã hoàn tất'
                  : stage === 'delivered'
                    ? 'Ảnh đã bàn giao'
                    : 'Theo dõi lịch chụp',
              action: link,
            };
    const crew = [
      ...(workflow.assignedPhotographer
        ? [{ ...workflow.assignedPhotographer, role: 'Thợ chính' }]
        : []),
      ...(workflow.assignedSupportPhotographers ?? []).map((person) => ({
        ...person,
        role: 'Thợ phụ',
      })),
    ].map((person) => ({
      id: person._id,
      name: person.name || 'Nhiếp ảnh',
      role: person.role,
      self: person._id === user?._id,
    }));
    return (
      <section className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            className="app-back-link inline-flex min-h-10 items-center gap-2 text-sm font-medium"
            to={backPath}
            state={backState}
          >
            <ArrowLeft size={17} aria-hidden="true" />
            {backPath.startsWith('/workflow-bookings')
              ? 'Đơn chụp ảnh'
              : backLabel.replace('← ', '')}
          </Link>
          <Button variant="ghost" disabled={loading || busy !== ''} onClick={() => void load()}>
            Tải lại hồ sơ
          </Button>
        </div>
        {error && (
          <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-destructive">
            {error}
          </p>
        )}
        <PhotographerOrder
          key={booking._id}
          service="yearbook"
          title={title}
          orderId={booking._id}
          subtitle={booking.school}
          status={bookingOrderStageLabels[stage]}
          step={photographerMilestone[stage] ?? -1}
          completed={stage === 'completed' || stage === 'delivered'}
          schedule={{
            label: terminal
              ? 'Lịch chụp đã hủy'
              : confirmed
                ? 'Lịch chụp đã chốt'
                : 'Lịch chụp dự kiến',
            date: formatDateOnly(shoot?.shootDate ?? booking.startAt),
            hours:
              shoot?.startTime && shoot.endTime ? `${shoot.startTime}–${shoot.endTime}` : undefined,
            location: shoot?.location || booking.location || 'Chưa có địa điểm',
          }}
          crew={crew}
          task={task}
          events={timeline.filter((event) => !event.action.startsWith('payment'))}
          scheduleDetails={
            <>
              <section className="admin-order__card space-y-3">
                <h2>Thông tin lớp</h2>
                <p>
                  {booking.packageName} · {booking.members} thành viên
                </p>
                {booking.contactName && <p>Người liên hệ · {booking.contactName}</p>}
                {booking.phone && (
                  <p>
                    Điện thoại · <a href={`tel:${booking.phone}`}>{booking.phone}</a>
                  </p>
                )}
                {(booking.note || legacyBooking?.note) && (
                  <div className="border-t pt-3">
                    <h3 className="font-semibold">Yêu cầu của lớp</h3>
                    <p className="whitespace-pre-wrap">{booking.note || legacyBooking?.note}</p>
                  </div>
                )}
                {terminal && booking.cancellationReason && <p>{booking.cancellationReason}</p>}
              </section>
              {photographerSchedule}
              {!!workflow.resources?.costumes.length && crewPanel}
            </>
          }
          delivery={
            workflow.progress ? (
              deliveryPanel
            ) : (
              <p className="text-sm text-muted-foreground">Chưa có thông tin bàn giao.</p>
            )
          }
        />
      </section>
    );
  }

  return (
    <DetailContainer
      className={
        customer
          ? 'customer-orders customer-orders--detail'
          : adminWorkspace
            ? 'min-w-0 space-y-4'
            : 'mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          className={
            customer
              ? 'customer-back-link'
              : 'app-back-link inline-flex min-h-10 items-center text-sm font-medium text-primary'
          }
          to={backPath}
          state={backState}
        >
          {adminWorkspace && !returningToClass && backPath.startsWith('/workflow-bookings')
            ? '← Đơn chụp ảnh'
            : backLabel}
        </Link>
        <Button variant="outline" disabled={busy !== ''} onClick={() => void load()}>
          Tải lại hồ sơ
        </Button>
      </div>
      {error && (
        <p
          role="alert"
          className={
            customer
              ? 'customer-order-error'
              : 'rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive'
          }
        >
          {error}
        </p>
      )}

      {adminWorkspace ? (
        <AdminYearbookOrder
          record={record}
          tab={adminTab.orderId === booking._id ? adminTab.value : 'overview'}
          onTabChange={(value) => setAdminTab({ orderId: booking._id, value })}
          title={title}
          now={now}
          canEditMembers={canEditMembers}
          canConfirmResources={canConfirmResources}
          canQuote={canQuote}
          timeline={timeline}
          formatDate={formatDateOnly}
          formatTime={formatDateTime}
          panels={{
            schedule: (
              <>
                {crewPanel}
                {setupPanel}
                {resourcesPanel}
              </>
            ),
            students: studentsPanel,
            payments: (
              <>
                {depositPanel}
                {paymentsPanel}
                {!workflow.quote && (
                  <p className="text-sm text-muted-foreground">Chưa có báo giá để đối soát.</p>
                )}
              </>
            ),
            delivery: workflow.progress ? (
              deliveryPanel
            ) : (
              <p className="text-sm text-muted-foreground">Chưa có thông tin bàn giao.</p>
            ),
            history: historyPanel,
          }}
        />
      ) : (
        <>
          <header
            className={
              customer
                ? 'customer-order-surface'
                : 'space-y-3 rounded-2xl border bg-card p-5 sm:p-7'
            }
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p
                  className={
                    customer
                      ? 'customer-order-meta'
                      : 'text-xs font-semibold uppercase tracking-[0.14em] text-primary'
                  }
                >
                  Hồ sơ chụp kỉ yếu
                </p>
                <h1 className={customer ? 'customer-page-title mt-1' : 'mt-1 text-2xl font-bold'}>
                  {title}
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  {booking.packageName} · {booking.members} thành viên
                </p>
              </div>
              <div className="space-y-1 text-right">
                <span
                  className={
                    customer
                      ? 'customer-status'
                      : 'inline-flex rounded-full bg-primary/10 px-3 py-1 text-sm font-medium'
                  }
                >
                  {bookingOrderStatusLabel(
                    booking.status,
                    workflow.lifecycle,
                    workflow.orderStage,
                    workflow.shootWindow,
                    now,
                  )}
                </span>
                <p className={customer ? 'customer-caption' : 'text-xs text-muted-foreground'}>
                  Phiên bản hồ sơ {workflow.version}
                </p>
              </div>
            </div>
            {booking.school && <p className="text-sm text-muted-foreground">{booking.school}</p>}
            <div
              className={
                customer
                  ? 'customer-order-summary customer-order-summary--four'
                  : 'grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4'
              }
            >
              {(isAdmin || isClient || isPhotographer) && (
                <p>
                  <span className="text-muted-foreground">Người liên hệ: </span>
                  {booking.contactName || 'Chưa có'}
                </p>
              )}
              {(isAdmin || isClient || isPhotographer) && (
                <p>
                  <span className="text-muted-foreground">Điện thoại: </span>
                  {booking.phone || 'Chưa có'}
                </p>
              )}
              <p>
                <span className="text-muted-foreground">Số lượng lớp: </span>
                {booking.members}
              </p>
              <p>
                <span className="text-muted-foreground">
                  {workflow.resources?.scheduleDetails
                    ? scheduleReleased
                      ? 'Lịch chụp đã hủy: '
                      : 'Lịch chụp đã chốt: '
                    : 'Thời gian lớp đề xuất: '}
                </span>
                {workflow.resources?.scheduleDetails ? (
                  <>
                    {formatDateOnly(workflow.resources.scheduleDetails.shootDate)} ·{' '}
                    {workflow.resources.scheduleDetails.startTime} –{' '}
                    {workflow.resources.scheduleDetails.endTime}
                  </>
                ) : (
                  <>
                    {formatDateTime(booking.startAt)} – {formatDateTime(booking.endAt)}
                  </>
                )}
              </p>
              <p>
                <span className="text-muted-foreground">
                  {workflow.resources?.scheduleDetails
                    ? 'Địa điểm đã chốt: '
                    : 'Địa điểm mong muốn: '}
                </span>
                {workflow.resources?.scheduleDetails?.location || booking.location}
              </p>
              <p>
                <span className="text-muted-foreground">Yêu cầu gửi lúc: </span>
                {formatDateTime(legacyBooking?.createdAt || workflow.createdAt)}
              </p>
            </div>
            {(isAdmin || isClient || isPhotographer) && (booking.note || legacyBooking?.note) && (
              <div className="mt-4 border-t pt-4 text-sm">
                <h2 className="font-semibold">Yêu cầu thêm của khách</h2>
                <p className="mt-2 whitespace-pre-wrap break-words">
                  {booking.note || legacyBooking?.note}
                </p>
              </div>
            )}
            {booking.status === 'pending' && (
              <p
                className={
                  customer ? 'customer-order-notice' : 'rounded-lg bg-amber-500/10 p-3 text-sm'
                }
              >
                Yêu cầu đang chờ studio xem xét. Thời gian đề xuất chưa giữ lịch.
              </p>
            )}
            {booking.status === 'approved' && workflow.lifecycle !== 'cancelled' && (
              <p
                className={
                  customer ? 'customer-order-notice' : 'rounded-lg bg-emerald-600/10 p-3 text-sm'
                }
              >
                {booking.packageAgreement || workflow.packageReservation
                  ? workflow.resources?.scheduleId
                    ? 'Lịch đã chốt theo thông tin gói đã xác nhận. Hoàn thiện danh sách thành viên trước buổi chụp.'
                    : 'Studio đã duyệt gói và giữ ekip tạm thời. Ghi nhận đủ cọc trong hạn để tự động chốt lịch.'
                  : 'Studio đã duyệt tiếp nhận yêu cầu. Lịch chỉ được giữ sau khi khách đồng ý báo giá, đặt cọc và studio xác nhận nguồn lực.'}
              </p>
            )}
            {booking.status === 'rejected' && (
              <p
                className={
                  customer ? 'customer-order-inset' : 'rounded-lg bg-destructive/10 p-3 text-sm'
                }
              >
                Studio đã từ chối yêu cầu này.
              </p>
            )}
            {booking.status === 'cancelled' && (
              <p className={customer ? 'customer-order-notice' : 'rounded-lg bg-muted p-3 text-sm'}>
                {booking.cancellationReason || 'Yêu cầu đã được hủy.'}
                {booking.cancelledAt && <> Hủy lúc {formatDateTime(booking.cancelledAt)}.</>}
              </p>
            )}
          </header>

          <section
            className={customer ? 'customer-order-surface' : 'rounded-2xl border p-5 sm:p-6'}
          >
            <BookingOrderProgress record={record!} />
          </section>
          {crewPanel}
          {depositPanel}
          {photographerSchedule}
          {setupPanel}
          {paymentsPanel}
          {studentsPanel}
          {resourcesPanel}
          {deliveryPanel}
          {historyPanel}
        </>
      )}
    </DetailContainer>
  );
}
