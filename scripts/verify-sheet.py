#!/usr/bin/env python3
"""candidates-sheet.xlsx 를 openpyxl 로 열어 8개 탭과 수식이 온전한지 확인한다.

    python3 scripts/verify-sheet.py data/candidates-sheet.xlsx

openpyxl 은 선택 사항입니다(테스트·CI 는 Node 만 씁니다). 없으면 pip install openpyxl.
"""
import sys
from openpyxl import load_workbook

EXPECTED = ["전체 요약", "전체 후보", "기업", "단체", "사이트·앱", "방송·콘텐츠", "인물", "출처·기준표"]


def main(path: str) -> int:
    problems = []
    wb = load_workbook(path, data_only=False)
    names = wb.sheetnames
    print(f"탭 {len(names)}개: {', '.join(names)}")
    if names != EXPECTED:
        problems.append(f"탭 이름/순서가 다릅니다: {names} (기대: {EXPECTED})")

    for name in names:
        ws = wb[name]
        print(f"- {name}: {ws.max_row}행 × {ws.max_column}열")
        if ws.max_row < 2:
            problems.append(f"{name}: 데이터가 없습니다")

    # 후보 시트: 수식 열 5개가 비어 있지 않은지
    for name in names[1:7]:
        ws = wb[name]
        checked = 0
        for row in range(2, min(ws.max_row, 60) + 1):
            if ws.cell(row=row, column=1).value in (None, ""):
                continue
            for col, label in ((12, "인증 점수"), (13, "최신성"), (14, "총점"), (15, "판정"), (16, "관문")):
                v = ws.cell(row=row, column=col).value
                if not (isinstance(v, str) and v.startswith("=")):
                    problems.append(f"{name}!R{row}C{col} {label}: 수식이 아닙니다 ({v!r})")
                    break
            checked += 1
        print(f"    수식 확인 {checked}행")
        if checked == 0:
            problems.append(f"{name}: 후보 행이 없습니다")

    # 분야 탭에는 그 분야만 있는지 (열 B = 분야)
    for name in EXPECTED[2:7]:
        ws = wb[name]
        cats = {ws.cell(row=r, column=2).value for r in range(2, ws.max_row + 1) if ws.cell(row=r, column=1).value}
        cats.discard(None)
        if cats - {name}:
            problems.append(f"{name}: 다른 분야가 섞였습니다 {sorted(cats)}")

    # 전체 요약 수치가 전체 후보 수와 맞는지
    summary = wb["전체 요약"]
    total_row = None
    for r in range(2, summary.max_row + 1):
        if summary.cell(row=r, column=1).value == "합계":
            total_row = r
            break
    all_rows = sum(1 for r in range(2, wb["전체 후보"].max_row + 1)
                   if wb["전체 후보"].cell(row=r, column=1).value
                   and wb["전체 후보"].cell(row=r, column=2).value)
    if total_row is None:
        problems.append("전체 요약에 합계 행이 없습니다")
    else:
        total = summary.cell(row=total_row, column=2).value
        print(f"합계 후보 수 {total} · 전체 후보 데이터 {all_rows}행")
        if total != all_rows:
            problems.append(f"합계({total})와 전체 후보 행 수({all_rows})가 다릅니다")

    # 기준표
    ref = wb["출처·기준표"]
    ref_rows = sum(1 for r in range(2, ref.max_row + 1) if ref.cell(row=r, column=5).value not in (None, ""))
    print(f"기준표 {ref_rows}줄")
    if ref_rows < 10:
        problems.append(f"기준표가 너무 적습니다: {ref_rows}")

    if problems:
        print("\n문제:")
        for p in problems:
            print(" -", p)
        return 1
    print("\nOK — 8개 탭·수식·분야 분리·합계 모두 정상")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "data/candidates-sheet.xlsx"))
