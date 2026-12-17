// tests/unit/symbols.test.js — extension/shared/ 의 함수·상수가 모두 로드되는지 (파일을 빠뜨리거나 이름이 바뀐 경우)
// tests/test-runner.html 이 불러옵니다 (describe · it · assert… 도 거기에 있음). 실행 방법은 tests/unit/README.md

describe('공통 코드(shared/*.js) 심볼 무결성 검증', () => {
  // shared/ 에 함수나 상수를 새로 만들면 여기에도 적습니다 (빠진 함수는 `node scripts/validate.js` 가 알려 줍니다).
  // 이름을 바꾸거나 지웠는데 여기에 남아 있으면 "… is not defined" 로 실패합니다.
  it('필수 공유 함수 및 상수가 전역 스코프에 정상 로드됨', () => {
    const functionsByFile = {
      'base.js': [
        debounce, mergeHandles, isHexColor, isValidMode, getHandleFromProfileHref, getBrowserKind, parseHandles
      ],
      'i18n.js': [
        normalizeLanguage, formatMessage, translate, setRichText, setTranslatedText, applyTranslations
      ],
      'list-names.js': [
        isSystemListName, isValidListName, isPlaceholderListName, cleanListName, isFallbackListName, getManualListNameError
      ],
      'list-data.js': [
        sanitizeListsObject, resolveListKey, pickListKeyForId, moveRenamedList, prepareIncomingMembers, prepareListEntry,
        mergeManualMembers, applyListSave, applyListReplace, applyListRenameFromPage, canAutoRemoveMembers, applyManualAdd, renameList,
        removeMemberFromLists, isValidListPriority, sortListsByPriority, moveListPriority, clearListPriority,
        hasCustomPriority
      ],
      'list-page.js': [
        parseListUrl, isNewLayout, getPageColumn, getTabName, getActiveTabText, getScrapeBlockReason, getSyncTabError,
        getMemberListDialog, isNewMemberDialog, isListPageColumn, isListPageBehindDialog,
        firstValidCleanName, isRecommendationTitle, getListNameFromPage, isRecoLabel, findUserCells, getPrecedingSectionHeading,
        getLastHeadingBefore, isExcludedUserCell, getNonMemberHandles, getHandleFromUserCell, getCellOffsetY, getVisibleBounds,
        readMemberListWindow, readNewMemberListWindow, trackMemberListProgress, findMemberListScroller, getAutoScanStep, nextAutoScanStep,
        extractMembersFromContainer, buildScrapeSignature
      ],
      'badges.js': [
        buildHandleMap, diffHandleMaps, isTweetAffected, applyBadgeStyle, normalizeListStyle,
        getEffectiveBadgeSettings, normalizeBadgeSettings, normalizeDisplaySettings, parseDisplayNumber, applyBadgeLayout, setListStyle,
        clearAllListStyles, countListsWithStyle,
        getTweetAuthors, getNameAreaFromHandle, getBadgeAnchor, splitTimelineBadges, getHandleFromUserInfo, addBadges, resetTweetStyle, renderTweet,
        isOwnInjectedNode
      ],
      'backup.js': [
        buildBackup, parseBackup, normalizeImportedLists, mergeImportedLists
      ],
      'health.js': [
        countProfileLinks, diagnoseStructure, diagnoseMembersView, diagnoseTimeline, getStructureWarnings
      ],
      'ui.js': [
        normalizeUiSettings, sortListNames, summarizeMembers
      ]
    };
    Object.keys(functionsByFile).forEach((file) => {
      functionsByFile[file].forEach((fn, i) => assertEqual(typeof fn, 'function', `shared/${file} 의 ${i + 1}번째`));
    });

    const constants = [
      AG_DEFAULT_BADGE_SETTINGS, AG_DEFAULT_LIST_COLOR, AG_VALID_MODES, AG_HANDLE_RE, AG_HEX_COLOR_RE,
      AG_PROFILE_HREF_RE, AG_SYSTEM_LIST_NAMES, AG_PLACEHOLDER_LIST_NAMES, AG_SYSTEM_NAME_WITH_PUNCT_RE, AG_NEW_TAB_TITLE_PREFIX_RE, AG_LIST_NAME_CLEANUP_RULES,
      AG_MEMBER_TAB_NAMES, AG_SUGGESTED_TAB_NAMES, AG_NON_USER_LIST_PATHS, AG_MEMBER_LINK_IGNORE, AG_RECO_LABELS,
      AG_USER_CELL_SELECTOR, AG_LIST_ROW_SELECTOR, AG_NEW_LAYOUT_SELECTOR, AG_X_URL_RE, AG_HEADING_SELECTOR, AG_LIST_NAME_SOURCES, AG_AUTO_SCAN_DEFAULTS, AG_FONT_FAMILIES, AG_FONT_LABELS, AG_LIST_STYLE_KEYS,
      AG_TWEET_SELECTOR, AG_USER_NAME_SELECTOR, AG_HANDLE_TEXT_SELECTOR, AG_QUOTE_SELECTOR, AG_DEFAULT_DISPLAY_SETTINGS, AG_DISPLAY_NUMBER_RANGES,
      AG_BADGE_RADII, AG_DIM_OPACITY, AG_DIM_TARGET_SELECTOR, AG_BACKUP_APP,
      AG_HEALTH_AREA_LABELS, AG_NAV_PATHS, AG_NOTIFICATION_SELECTOR, AG_THEMES, AG_LIST_SORTS, AG_MODE_LABELS, AG_SWATCH_COLORS,
      AG_LANGUAGES, AG_DEFAULT_LANGUAGE, AG_LANGUAGE_NAMES, AG_I18N_ATTRIBUTES, AG_MESSAGES
    ];
    constants.forEach((value, i) => assert(value !== undefined && value !== null, `${i + 1}번째 상수`));
    assertEqual(typeof AG_DEFAULT_BADGE_SETTINGS, 'object');
    assert(AG_HANDLE_RE instanceof RegExp, 'AG_HANDLE_RE 정규식 상수가 존재해야 함');
  });
});
