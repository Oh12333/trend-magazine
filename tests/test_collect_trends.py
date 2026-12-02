#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""collect_trends.py 단위 테스트.

실행:
    cd projects/trend-magazine && python3 -m unittest discover -s tests -v
"""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import collect_trends as ct  # noqa: E402


def entry(keyword: str, source_id: str = "t", strength: float = 50.0) -> dict:
    return {
        "keyword": keyword,
        "rank": 1,
        "status": None,
        "traffic": "",
        "link": "",
        "news": [],
        "derived": None,
        "mentions": None,
        "source_id": source_id,
        "source_name": source_id,
        "weight": 1.0,
        "strength": strength,
    }


class TokenTests(unittest.TestCase):
    """토큰화: 조사 처리와 기호 분리."""

    def test_spy_word_not_truncated(self):
        # '스파이'의 '이'는 조사가 아니라 단어의 일부다.
        self.assertEqual(ct.tokens("스파이"), ["스파이"])
        self.assertEqual(ct.tokens("젠슨 황 앨리스 스파이 아니라고 해"), ["젠슨", "앨리스", "스파이"])

    def test_subject_particle_still_stripped(self):
        # 받침 있는 어간 뒤의 '이'는 조사이므로 그대로 정규화한다.
        self.assertEqual(ct.tokens("경찰이 검거"), ["경찰", "검거"])
        # 받침 없는 어간 뒤의 '가'도 조사다.
        self.assertEqual(ct.tokens("엄마가 요리"), ["엄마", "요리"])

    def test_words_ending_in_vowel_i_kept(self):
        for word in ("아이", "종이", "고양이", "스파이"):
            toks = ct.tokens(word)
            self.assertTrue(toks, word)
            self.assertNotEqual(toks[0], "고양", word)

    def test_heart_symbol_splits_tokens(self):
        self.assertEqual(ct.tokens("강균성♥유하진 혼전순결"), ["강균성", "유하진", "혼전순결"])
        self.assertEqual(ct.tokens("강균성♡유하진"), ["강균성", "유하진"])
        self.assertEqual(ct.tokens("A+B 계약"), ["계약"])

    def test_symbol_is_separator_in_display_text_too(self):
        self.assertEqual(ct.norm_keyword("강균성♥유하진 혼전순결 가치관 맞아"), "강균성 유하진 혼전순결 가치관 맞아")


class DecimalTests(unittest.TestCase):
    """숫자 사이 소수점 보존."""

    def test_decimal_point_preserved(self):
        self.assertEqual(ct.norm_keyword("4.1조"), "4.1조")
        self.assertEqual(ct.norm_keyword("4.1조 순증"), "4.1조 순증")
        self.assertEqual(ct.tokens("4.1조 투자"), ["4.1조", "투자"])
        self.assertEqual(ct.norm_keyword("3.5% 상승"), "3.5% 상승")

    def test_sentence_period_still_removed(self):
        self.assertEqual(ct.norm_keyword("삼성전자."), "삼성전자")
        self.assertEqual(ct.norm_keyword("4.1조."), "4.1조")
        self.assertEqual(ct.norm_keyword("U.S. 관세"), "U S 관세")

    def test_decimal_survives_clean_text_pipeline(self):
        # 요약·헤드라인 정리(clean_text)를 거쳐도 '4 1조'로 깨지지 않는다.
        self.assertEqual(ct.clean_text("외환보유액 4.1조 달러"), "외환보유액 4.1조 달러")
        self.assertNotIn("4 1조", ct.clean_text("외환보유액 4.1조 달러"))


class ClusterMergeTests(unittest.TestCase):
    """유사도 병합 (어제 실제로 갈라졌던 중복 쌍)."""

    PAIR_SPY = ("젠슨 황 앨리스 스파이 아니라고 해", "젠슨 황 스파이 의혹 해명")
    PAIR_WEDDING = ("강균성 유하진 혼전순결", "강균성♥유하진 혼전순결 가치관 맞아")

    def test_spy_pair_similarity(self):
        a, b = self.PAIR_SPY
        sim = ct.token_similarity(ct.tokens(a), ct.tokens(b))
        self.assertGreaterEqual(sim, 0.5, f"유사도 {sim}")

    def test_wedding_pair_similarity(self):
        a, b = self.PAIR_WEDDING
        sim = ct.token_similarity(ct.tokens(a), ct.tokens(b))
        self.assertGreaterEqual(sim, 0.5, f"유사도 {sim}")

    def _cluster_count(self, *keywords: str) -> int:
        entries = [entry(kw, source_id=f"s{i}", strength=80.0 - 10 * i) for i, kw in enumerate(keywords)]
        return len(ct.build_clusters(entries))

    def test_spy_pair_merges_into_one_cluster(self):
        self.assertEqual(self._cluster_count(*self.PAIR_SPY), 1)

    def test_wedding_pair_merges_into_one_cluster(self):
        self.assertEqual(self._cluster_count(*self.PAIR_WEDDING), 1)

    def test_unrelated_keywords_stay_separate(self):
        self.assertEqual(self._cluster_count("삼성전자 영업이익", "삼성sdi 배터리"), 2)
        self.assertEqual(self._cluster_count("예산안 국회 통과", "외환보유액 증가"), 2)
        self.assertEqual(self._cluster_count("워런 버핏 별세", "나는 솔로 출연자"), 2)

    def test_decimal_keyword_cluster_key_stable(self):
        # 같은 4.1조 표기는 하나로, 4 1조로 깨진 표기는 생기지 않는다.
        self.assertEqual(self._cluster_count("4.1조 순증", "4.1조 순증"), 1)
        self.assertEqual(ct.tokens("4.1조 순증"), ["4.1조", "순증"])


if __name__ == "__main__":
    unittest.main()
