import React, { useMemo } from 'react';
import { DailyOvertimeReport, getEffectiveMemberHours } from '../types/overtimeReport';
import { DayReportMeta } from '../utils/lunarDate';

interface ZaloOvertimeTableProps {
  report: DailyOvertimeReport;
  dayMeta: DayReportMeta;
}

const cellBaseStyle: React.CSSProperties = {
  border: '1px solid #000000',
  padding: '6px 8px',
  fontFamily: '"Times New Roman", Times, serif',
  fontSize: '13px',
  color: '#000000',
  boxSizing: 'border-box',
};

function thStyle(overrides?: React.CSSProperties): React.CSSProperties {
  return {
    ...cellBaseStyle,
    backgroundColor: '#C6D9F1',
    fontWeight: 'bold',
    textAlign: 'center',
    verticalAlign: 'middle',
    ...overrides,
  };
}

function tdStyle(overrides?: React.CSSProperties): React.CSSProperties {
  return {
    ...cellBaseStyle,
    backgroundColor: '#FFFFFF',
    verticalAlign: 'middle',
    ...overrides,
  };
}

export function ZaloOvertimeTable({ report, dayMeta }: ZaloOvertimeTableProps) {
  const reasonLines = useMemo(() => {
    if (!report.reason || !report.reason.trim()) {
      return ['Triển khai công việc tự động hoá theo tiến độ'];
    }
    const lines = report.reason
      .split(/\r?\n/)
      .map((s) => s.trimEnd());
    while (lines.length > 0 && !lines[0].trim()) lines.shift();
    while (lines.length > 0 && !lines[lines.length - 1].trim()) lines.pop();
    return lines.length > 0
      ? lines
      : ['Triển khai công việc tự động hoá theo tiến độ'];
  }, [report.reason]);

  const members = report.members || [];

  return (
    <div
      style={{
        backgroundColor: '#FFFFFF',
        color: '#000000',
        fontFamily: '"Times New Roman", Times, serif',
        padding: '20px 15px',
        width: '1100px',
        boxSizing: 'border-box',
      }}
    >
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          border: '1px solid #000000',
          fontFamily: '"Times New Roman", Times, serif',
          fontSize: '13px',
          tableLayout: 'fixed',
        }}
      >
        <colgroup>
          <col style={{ width: '95px', minWidth: '95px' }} />
          <col style={{ width: '185px' }} />
          <col style={{ width: '250px' }} />
          <col style={{ width: '85px' }} />
          <col style={{ width: '95px' }} />
          <col style={{ width: '85px' }} />
          <col style={{ width: '135px' }} />
          <col style={{ width: '140px' }} />
        </colgroup>

        {/* 3 Header Rows + Column Headers */}
        <thead>
          {/* Hàng 1 */}
          <tr style={{ height: '30px' }}>
            <th
              style={thStyle({
                width: '95px',
                minWidth: '95px',
                whiteSpace: 'nowrap',
              })}
            >
              Nhóm
            </th>
            <th
              style={thStyle({
                color: '#d00000',
                fontSize: '14px',
                fontWeight: 'bold',
              })}
            >
              TỰ ĐỘNG HOÁ
            </th>
            <th style={thStyle()}>WEEKDAY</th>
            <th style={thStyle()}>WEEKNUM</th>
            <th colSpan={2} style={thStyle()}>
              Lương
            </th>
            <th colSpan={2} style={thStyle()}>
              {dayMeta.tetTitle || 'Tết Đinh Mùi'}
            </th>
          </tr>

          {/* Hàng 2 */}
          <tr style={{ height: '30px' }}>
            <th
              style={thStyle({
                width: '95px',
                minWidth: '95px',
                whiteSpace: 'nowrap',
              })}
            >
              Dương lịch
            </th>
            <th
              style={thStyle({
                color: '#d00000',
                fontSize: '14px',
                fontWeight: 'bold',
              })}
            >
              {dayMeta.solarDateVi}
            </th>
            <th style={thStyle()}></th>
            <th style={thStyle()}></th>
            <th style={thStyle()}></th>
            <th style={thStyle()}></th>
            <th style={thStyle()}></th>
            <th style={thStyle()}></th>
          </tr>

          {/* Hàng 3 */}
          <tr style={{ height: '30px' }}>
            <th
              style={thStyle({
                width: '95px',
                minWidth: '95px',
                whiteSpace: 'nowrap',
              })}
            >
              Âm Lịch
            </th>
            <th style={thStyle()}>{dayMeta.lunarDateVi || dayMeta.lunarDateStr}</th>
            <th style={thStyle()}>{dayMeta.weekdayVi}</th>
            <th style={thStyle()}>{dayMeta.weeknum}</th>
            <th style={thStyle()}>{dayMeta.paydayCountdown}</th>
            <th style={thStyle()}></th>
            <th colSpan={2} style={thStyle()}>
              {dayMeta.tetCountdown}
            </th>
          </tr>

          {/* Hàng 4: Tiêu đề 8 cột của thân bảng */}
          <tr style={{ height: '32px' }}>
            <th
              style={thStyle({
                width: '95px',
                minWidth: '95px',
                whiteSpace: 'nowrap',
              })}
            >
              STT
            </th>
            <th style={thStyle()}>Danh sách phát sinh giờ công</th>
            <th style={thStyle()}>Lý do phát sinh giờ công</th>
            <th style={thStyle()}>Phát sinh từ</th>
            <th style={thStyle()}>Kết thúc phát sinh</th>
            <th style={thStyle()}>Tổng giờ phát sinh</th>
            <th style={thStyle()}>Kế hoạch hoàn thành</th>
            <th style={thStyle()}>Ghi chú</th>
          </tr>
        </thead>

        {/* Thân bảng */}
        <tbody>
          {members.map((m, idx) => {
            const isFullTime = m.isFullTime || (!m.isAttending && !m.isLeave);
            const isLeave = m.isLeave;
            const isWeekendMode =
              dayMeta.isSunday || report.dayType === 'Cuối tuần';
            const fallbackStart = isWeekendMode ? '07h30' : '16h10';
            const fallbackEnd = isWeekendMode ? '16h10' : '18h10';
            const effHours = getEffectiveMemberHours(m);
            const endTimeDisplay = m.actualEndTime?.trim()
              ? m.actualEndTime.trim()
              : m.endTime || fallbackEnd;

            return (
              <tr key={m.memberId || idx} style={{ height: '32px' }}>
                {/* 1. STT */}
                <td
                  style={tdStyle({
                    width: '95px',
                    minWidth: '95px',
                    textAlign: 'center',
                    whiteSpace: 'nowrap',
                  })}
                >
                  {idx + 1}
                </td>

                {/* 2. Danh sách phát sinh giờ công */}
                <td
                  style={tdStyle({
                    textAlign: 'left',
                    paddingLeft: '8px',
                    fontWeight: 'bold',
                  })}
                >
                  {m.memberName}
                </td>

                {/* 3. Lý do phát sinh giờ công (gộp dọc rowSpan trên hàng đầu tiên) */}
                {idx === 0 && (
                  <td
                    rowSpan={members.length}
                    style={tdStyle({
                      textAlign: 'left',
                      verticalAlign: 'middle',
                      padding: '10px 12px',
                      lineHeight: '1.5',
                      whiteSpace: 'pre-wrap',
                    })}
                  >
                    {reasonLines.map((line, lIdx) => (
                      <div
                        key={lIdx}
                        style={{
                          whiteSpace: 'pre-wrap',
                          marginBottom:
                            lIdx < reasonLines.length - 1 ? '4px' : '0',
                        }}
                      >
                        {line || '\u00A0'}
                      </div>
                    ))}
                  </td>
                )}

                {/* 4. Phát sinh từ */}
                <td style={tdStyle({ textAlign: 'center' })}>
                  {isLeave ? '—' : m.startTime || fallbackStart}
                </td>

                {/* 5 & 6. Kết thúc phát sinh & Tổng giờ phát sinh */}
                {isFullTime ? (
                  <td
                    colSpan={2}
                    style={tdStyle({
                      textAlign: 'center',
                      fontWeight: 'bold',
                      fontStyle: 'italic',
                    })}
                  >
                    Full time
                  </td>
                ) : isLeave ? (
                  <>
                    <td
                      style={tdStyle({
                        textAlign: 'center',
                        color: '#d00000',
                        fontWeight: 'bold',
                      })}
                    >
                      Nghỉ
                    </td>
                    <td style={tdStyle({ textAlign: 'center' })}>—</td>
                  </>
                ) : (
                  <>
                    <td style={tdStyle({ textAlign: 'center' })}>
                      {endTimeDisplay}
                    </td>
                    <td
                      style={tdStyle({
                        textAlign: 'center',
                        fontWeight: 'bold',
                      })}
                    >
                      {effHours > 0
                        ? `${effHours}h`
                        : m.hours > 0
                        ? `${m.hours}h`
                        : '—'}
                    </td>
                  </>
                )}

                {/* 7. Kế hoạch hoàn thành */}
                <td style={tdStyle({ textAlign: 'left', paddingLeft: '6px' })}>
                  {isLeave ? '—' : m.planCompletion || ''}
                </td>

                {/* 8. Ghi chú */}
                <td
                  style={tdStyle({
                    textAlign: 'left',
                    paddingLeft: '6px',
                    whiteSpace: 'pre-line',
                  })}
                >
                  {isLeave ? (
                    <span style={{ color: '#d00000', fontWeight: 'bold' }}>
                      {m.notes?.trim() || 'Nghỉ'}
                    </span>
                  ) : (
                    <span>
                      {m.notes || ''}
                      {m.actualVarianceReason
                        ? ` (${m.actualVarianceReason})`
                        : ''}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
