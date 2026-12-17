// Copyright (C) 2021-2022 Intel Corporation
// Copyright (C) CVAT.ai Corporation
//
// SPDX-License-Identifier: MIT

import React from 'react';
import { connect } from 'react-redux';
import { withRouter } from 'react-router';
import { RouteComponentProps } from 'react-router-dom';
import message from 'antd/lib/message';

import {
    changeFrameAsync,
    changeWorkspaceAsync,
    setHoveredChapter as setHoveredChapterAction,
    collectStatisticsAsync,
    deleteFrameAsync,
    redoActionAsync,
    restoreFrameAsync,
    saveAnnotationsAsync,
    searchAnnotationsAsync,
    searchChaptersAsync,
    setForceExitAnnotationFlag as setForceExitAnnotationFlagAction,
    setNavigationType as setNavigationTypeAction,
    showFilters as showFiltersAction,
    showStatistics as showStatisticsAction,
    switchNavigationBlocked as switchNavigationBlockedAction,
    switchPlay,
    switchShowSearchFramesModal as switchShowSearchFramesModalAction,
    undoActionAsync,
} from 'actions/annotation-actions';
import AnnotationTopBarComponent from 'components/annotation-page/top-bar/top-bar';
import {
    Canvas, CanvasMode, RectDrawingMethod, CanvasHistorySource,
} from 'cvat-canvas-wrapper';
import { Canvas3d } from 'cvat-canvas3d-wrapper';
import { FramesMetaData, Job } from 'cvat-core-wrapper';
import {
    ActiveControl, CombinedState, FrameSpeed, NavigationType, Workspace,
} from 'reducers';
import { isAbleToChangeFrame, jobHasUnsavedChanges } from 'utils/annotation';
import { KeyMap } from 'utils/mousetrap-react';
import { writeLatestFrame } from 'utils/remember-latest-frame';
import { finishDraw } from 'utils/drawing';
import { toClipboard } from 'utils/to-clipboard';
import { Chapter } from 'cvat-core/src/frames';

interface StateToProps {
    chapters: Chapter[];
    hoveredChapter: number | null;
    jobInstance: Job;
    frameIsDeleted: boolean;
    frameNumber: number;
    frameFilename: string;
    frameStep: number;
    frameSpeed: FrameSpeed;
    frameDelay: number;
    frameFetching: boolean;
    playing: boolean;
    saving: boolean;
    canvasIsReady: boolean;
    undoAction?: string;
    redoAction?: string;
    canvasUndoAction?: string;
    canvasRedoAction?: string;
    canvasHistorySource?: CanvasHistorySource;
    autoSave: boolean;
    autoSaveInterval: number;
    showDeletedFrames: boolean;
    workspace: Workspace;
    keyMap: KeyMap;
    normalizedKeyMap: Record<string, string>;
    canvasInstance: Canvas | Canvas3d;
    forceExit: boolean;
    ranges: string;
    activeControl: ActiveControl;
    rectDrawingMethod?: RectDrawingMethod;
    annotationFilters: object[];
    initialOpenGuide: boolean;
    navigationType: NavigationType;
    showSearchFrameByName: boolean;
}

interface DispatchToProps {
    onChangeFrame(frame: number, fillBuffer?: boolean, frameStep?: number): void;
    onSwitchPlay(playing: boolean): void;
    switchShowSearchPallet(visible: boolean): void;
    onSaveAnnotation(): void;
    showStatistics(sessionInstance: Job): void;
    showFilters(): void;
    undo(): void;
    redo(): void;
    searchAnnotations(
        sessionInstance: Job,
        frameFrom: number,
        frameTo: number,
        generalFilters?: {
            isEmptyFrame: boolean;
        },
    ): void;
    searchChapters(
        sessionInstance: Job,
        frameFrom: number,
        frameTo: number,
    ): void;
    setForceExitAnnotationFlag(forceExit: boolean): void;
    changeWorkspace(workspace: Workspace): void;
    setHoveredChapter(id: number | null): void;
    deleteFrame(frame: number): void;
    restoreFrame(frame: number): void;
    switchNavigationBlocked(blocked: boolean): void;
    setNavigationType(navigationType: NavigationType): void;
}

function mapStateToProps(state: CombinedState): StateToProps {
    const {
        annotation: {
            player: {
                playing,
                ranges,
                frame: {
                    data: { deleted: frameIsDeleted },
                    filename: frameFilename,
                    number: frameNumber,
                    delay: frameDelay,
                    fetching: frameFetching,
                },
                navigationType,
                hoveredChapter,
            },
            annotations: {
                saving: { uploading: saving, forceExit },
                history,
                filters: annotationFilters,
            },
            job: { instance: jobInstance, queryParameters: { initialOpenGuide }, meta },
            canvas: {
                ready: canvasIsReady,
                instance: canvasInstance,
                activeControl,
                history: {
                    source: canvasHistorySource,
                    undoAction: canvasUndoAction,
                    redoAction: canvasRedoAction,
                },
            },
            drawing: { activeRectDrawingMethod: rectDrawingMethod },
            workspace,
        },
        settings: {
            player: { frameSpeed, frameStep, showDeletedFrames },
            workspace: {
                autoSave,
                autoSaveInterval,
            },
        },
        shortcuts: { keyMap, normalizedKeyMap },
    } = state;

    let showSearchFrameByName = false;
    if (meta?.frames && meta.frames.length > 0) {
        const firstName = meta.frames[0].name;
        showSearchFrameByName = !meta.frames.every(
            (frame: FramesMetaData['frames'][number]) => frame.name === firstName,
        );
    }

    const chapters = meta?.chapters ?? [];

    return {
        chapters,
        frameIsDeleted,
        frameStep,
        frameSpeed,
        frameDelay,
        frameFetching,
        playing,
        canvasIsReady,
        hoveredChapter,
        saving,
        frameNumber,
        frameFilename,
        jobInstance: jobInstance as Job,
        undoAction: history.undo.length ? history.undo[history.undo.length - 1][0] : undefined,
        redoAction: history.redo.length ? history.redo[history.redo.length - 1][0] : undefined,
        canvasUndoAction,
        canvasRedoAction,
        canvasHistorySource,
        autoSave,
        autoSaveInterval,
        showDeletedFrames,
        workspace,
        keyMap,
        normalizedKeyMap,
        canvasInstance: canvasInstance as NonNullable<typeof canvasInstance>,
        forceExit,
        activeControl,
        rectDrawingMethod,
        ranges,
        annotationFilters,
        initialOpenGuide,
        navigationType,
        showSearchFrameByName,
    };
}

function mapDispatchToProps(dispatch: any): DispatchToProps {
    return {
        onChangeFrame(frame: number, fillBuffer?: boolean, frameStep?: number): void {
            dispatch(changeFrameAsync(frame, fillBuffer, frameStep));
        },
        onSwitchPlay(playing: boolean): void {
            dispatch(switchPlay(playing));
        },
        onSaveAnnotation(): void {
            dispatch(saveAnnotationsAsync());
        },
        showStatistics(sessionInstance: Job): void {
            dispatch(collectStatisticsAsync(sessionInstance));
            dispatch(showStatisticsAction(true));
        },
        showFilters(): void {
            dispatch(showFiltersAction(true));
        },
        switchShowSearchPallet(visible: boolean): void {
            dispatch(switchShowSearchFramesModalAction(visible));
        },
        undo(): void {
            dispatch(undoActionAsync());
        },
        redo(): void {
            dispatch(redoActionAsync());
        },
        searchAnnotations(
            sessionInstance: Job,
            frameFrom: number,
            frameTo: number,
            generalFilters?: {
                isEmptyFrame: boolean;
            },
        ): void {
            dispatch(searchAnnotationsAsync(sessionInstance, frameFrom, frameTo, generalFilters));
        },
        searchChapters(
            sessionInstance: Job,
            frameFrom: number,
            frameTo: number,
        ) {
            dispatch(searchChaptersAsync(sessionInstance, frameFrom, frameTo));
        },
        changeWorkspace(workspace: Workspace): void {
            dispatch(changeWorkspaceAsync(workspace));
        },
        setHoveredChapter(id: number | null) {
            dispatch(setHoveredChapterAction(id));
        },
        setForceExitAnnotationFlag(forceExit: boolean): void {
            dispatch(setForceExitAnnotationFlagAction(forceExit));
        },
        deleteFrame(frame: number): void {
            dispatch(deleteFrameAsync(frame));
        },
        restoreFrame(frame: number): void {
            dispatch(restoreFrameAsync(frame));
        },
        switchNavigationBlocked(blocked: boolean): void {
            dispatch(switchNavigationBlockedAction(blocked));
        },
        setNavigationType(navigationType: NavigationType): void {
            dispatch(setNavigationTypeAction(navigationType));
        },
    };
}

type Props = StateToProps & DispatchToProps & RouteComponentProps;

interface State {
    prelabelReviewFrames: number[] | null;
}

class AnnotationTopBarContainer extends React.PureComponent<Props, State> {
    private inputFrameRef: React.RefObject<HTMLInputElement>;
    private autoSaveInterval: number | undefined;
    private isWaitingForPlayDelay: boolean;
    private unblock: any;

    constructor(props: Props) {
        super(props);
        this.isWaitingForPlayDelay = false;
        this.inputFrameRef = React.createRef<HTMLInputElement>();
        this.state = {
            prelabelReviewFrames: null,
        };
    }

    public componentDidMount(): void {
        const {
            autoSaveInterval, history, jobInstance, setForceExitAnnotationFlag,
        } = this.props;
        this.autoSaveInterval = window.setInterval(this.autoSave.bind(this), autoSaveInterval);

        this.initPrelabelReview();

        // eslint-disable-next-line @typescript-eslint/no-this-alias
        const self = this;
        this.unblock = history.block((location: any) => {
            const { forceExit, frameNumber } = self.props;
            const { id: jobID, taskId: taskID } = jobInstance;
            writeLatestFrame(jobInstance.id, frameNumber);

            if (
                jobHasUnsavedChanges(jobInstance) &&
                location.pathname !== `/tasks/${taskID}/jobs/${jobID}` &&
                !forceExit
            ) {
                return 'You have unsaved changes, please confirm leaving this page.';
            }

            if (forceExit) {
                setForceExitAnnotationFlag(false);
            }

            return undefined;
        });

        window.addEventListener('beforeunload', this.beforeUnloadCallback);
    }

    public componentDidUpdate(prevProps: Props): void {
        const { autoSaveInterval } = this.props;

        if (autoSaveInterval !== prevProps.autoSaveInterval) {
            if (this.autoSaveInterval) window.clearInterval(this.autoSaveInterval);
            this.autoSaveInterval = window.setInterval(this.autoSave.bind(this), autoSaveInterval);
        }
        this.handlePlayIfNecessary();
    }

    public componentWillUnmount(): void {
        window.clearInterval(this.autoSaveInterval);
        window.removeEventListener('beforeunload', this.beforeUnloadCallback);
        this.unblock();
    }

    private async initPrelabelReview(): Promise<void> {
        const searchParams = new URLSearchParams(window.location.search);
        if (searchParams.get('prelabelReview') !== '1') {
            return;
        }

        const { jobInstance } = this.props;
        try {
            const response = await fetch(`/api/jobs/${jobInstance.id}/prelabel-review/frames`, {
                credentials: 'same-origin',
            });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            const data = await response.json();
            const frames: number[] = Array.from(new Set<number>(
                (data.frames || [])
                    .map((item: { frame_index: number }) => item.frame_index)
                    .filter((frame: number) => (
                        Number.isInteger(frame) &&
                        frame >= jobInstance.startFrame &&
                        frame <= jobInstance.stopFrame
                    )),
            )).sort((a: number, b: number) => a - b);

            this.setState({ prelabelReviewFrames: frames });

            if (!frames.length) {
                message.info('Không có ảnh cần review');
                return;
            }

            if (this.props.frameNumber !== frames[0]) {
                this.changeFrame(frames[0]);
            }
        } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            message.error(`Không tải được danh sách ảnh cần review: ${detail}`);
        }
    }

    private findReviewIndexAtOrAfter(frames: number[], frame: number): number {
        let low = 0;
        let high = frames.length;

        while (low < high) {
            const middle = Math.floor((low + high) / 2);
            if (frames[middle] < frame) {
                low = middle + 1;
            } else {
                high = middle;
            }
        }

        return low;
    }

    private nearestReviewFrame(frames: number[], frame: number): number {
        const position = this.findReviewIndexAtOrAfter(frames, frame);
        if (position <= 0) {
            return frames[0];
        }
        if (position >= frames.length) {
            return frames[frames.length - 1];
        }

        const after = frames[position];
        const before = frames[position - 1];
        return (after - frame) < (frame - before) ? after : before;
    }

    private moveToNextReviewFrame(): boolean {
        const frames = this.state.prelabelReviewFrames;
        if (frames === null) {
            return false;
        }
        if (!frames.length) {
            return true;
        }

        const { frameNumber, playing, onSwitchPlay } = this.props;
        let position = this.findReviewIndexAtOrAfter(frames, frameNumber);
        if (position < frames.length && frames[position] === frameNumber) {
            position += 1;
        }
        if (position >= frames.length) {
            return true;
        }

        if (playing) {
            onSwitchPlay(false);
        }
        this.changeFrame(frames[position]);
        return true;
    }

    private moveToPrevReviewFrame(): boolean {
        const frames = this.state.prelabelReviewFrames;
        if (frames === null) {
            return false;
        }
        if (!frames.length) {
            return true;
        }

        const { frameNumber, playing, onSwitchPlay } = this.props;
        const position = this.findReviewIndexAtOrAfter(frames, frameNumber) - 1;
        if (position < 0) {
            return true;
        }

        if (playing) {
            onSwitchPlay(false);
        }
        this.changeFrame(frames[position]);
        return true;
    }

    private markReviewFrameReviewed(frame: number): void {
        const frames = this.state.prelabelReviewFrames;
        if (frames === null || !frames.includes(frame)) {
            return;
        }

        const { jobInstance } = this.props;
        this.setState({ prelabelReviewFrames: frames.filter((item) => item !== frame) });

        const csrfToken = document.cookie
            .split('; ')
            .find((row) => row.startsWith('csrftoken='))
            ?.split('=')[1];
        fetch(`/api/jobs/${jobInstance.id}/prelabel-review/reviewed`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json',
                ...(csrfToken ? { 'X-CSRFTOKEN': csrfToken } : {}),
            },
            body: JSON.stringify({ frames: [frame] }),
        }).catch(() => undefined);
    }

    private onMarkPrelabelReviewed = (): void => {
        const frames = this.state.prelabelReviewFrames;
        if (frames === null || !frames.length) {
            return;
        }

        const { frameNumber, playing, onSwitchPlay } = this.props;
        this.markReviewFrameReviewed(frameNumber);

        const remaining = frames.filter((frame) => frame !== frameNumber);
        if (!remaining.length) {
            message.success('Đã review xong ảnh cuối cùng');
            return;
        }

        const position = this.findReviewIndexAtOrAfter(remaining, frameNumber + 1);
        if (position < remaining.length) {
            if (playing) {
                onSwitchPlay(false);
            }
            this.changeFrame(remaining[position]);
        }
    };

    private exitPrelabelReview = (): void => {
        this.setState({ prelabelReviewFrames: null });
        const url = new URL(window.location.href);
        url.searchParams.delete('prelabelReview');
        window.history.replaceState({}, '', `${url.pathname}${url.search}`);
    };

    private async handlePlayIfNecessary(): Promise<void> {
        const {
            jobInstance,
            frameNumber,
            frameDelay,
            frameFetching,
            playing,
            canvasIsReady,
            onSwitchPlay,
            onChangeFrame,
        } = this.props;

        const { stopFrame } = jobInstance;

        if (playing && canvasIsReady && !frameFetching && !this.isWaitingForPlayDelay) {
            this.isWaitingForPlayDelay = true;
            try {
                await new Promise((resolve) => {
                    setTimeout(resolve, frameDelay);
                });

                const { playing: currentPlaying, showDeletedFrames } = this.props;

                if (currentPlaying) {
                    const nextCandidate = frameNumber + 1;
                    if (nextCandidate > stopFrame) {
                        onSwitchPlay(false);
                        return;
                    }

                    const next = await jobInstance.frames
                        .search({ notDeleted: !showDeletedFrames }, nextCandidate, stopFrame);
                    if (next !== null && isAbleToChangeFrame(next)) {
                        onChangeFrame(next, currentPlaying);
                    } else {
                        onSwitchPlay(false);
                    }
                }
            } finally {
                this.isWaitingForPlayDelay = false;
            }
        }
    }

    private undo = (): void => {
        const { undo, undoAction, canvasInstance } = this.props;

        if (canvasInstance instanceof Canvas) {
            if (canvasInstance.undo() || ![CanvasMode.IDLE, CanvasMode.SELECT].includes(canvasInstance.mode())) {
                return;
            }
        }

        if (isAbleToChangeFrame() && undoAction) {
            undo();
        }
    };

    private redo = (): void => {
        const { redo, redoAction, canvasInstance } = this.props;

        if (canvasInstance instanceof Canvas) {
            if (canvasInstance.redo() || ![CanvasMode.IDLE, CanvasMode.SELECT].includes(canvasInstance.mode())) {
                return;
            }
        }

        if (isAbleToChangeFrame() && redoAction) {
            redo();
        }
    };

    private showStatistics = (): void => {
        const { jobInstance, showStatistics } = this.props;
        showStatistics(jobInstance);
    };

    private showFilters = (): void => {
        const { showFilters } = this.props;
        showFilters();
    };

    private onSwitchPlay = (): void => {
        const {
            frameNumber, jobInstance, onSwitchPlay, playing,
        } = this.props;

        if (this.state.prelabelReviewFrames !== null) {
            if (playing) {
                onSwitchPlay(false);
            }
            return;
        }

        if (playing) {
            onSwitchPlay(false);
        } else if (frameNumber < jobInstance.stopFrame) {
            onSwitchPlay(true);
        }
    };

    private onFirstFrame = async (): Promise<void> => {
        const {
            frameNumber, jobInstance, playing,
            onSwitchPlay, showDeletedFrames,
        } = this.props;

        const reviewFrames = this.state.prelabelReviewFrames;
        if (reviewFrames !== null) {
            if (reviewFrames.length) {
                if (playing) {
                    onSwitchPlay(false);
                }
                this.changeFrame(reviewFrames[0]);
            }
            return;
        }

        const newFrame =
            await jobInstance.frames.search({ notDeleted: !showDeletedFrames }, jobInstance.startFrame, frameNumber);
        if (newFrame !== frameNumber && newFrame !== null) {
            if (playing) {
                onSwitchPlay(false);
            }
            this.changeFrame(newFrame);
        }
    };

    private onBackward = async (): Promise<void> => {
        if (this.moveToPrevReviewFrame()) {
            return;
        }

        const {
            frameNumber, frameStep, jobInstance, playing,
            onSwitchPlay, showDeletedFrames,
        } = this.props;

        const newFrame = await jobInstance.frames.search(
            { notDeleted: !showDeletedFrames, offset: frameStep },
            Math.max(jobInstance.startFrame, frameNumber - 1),
            jobInstance.startFrame,
        );

        if (newFrame !== frameNumber && newFrame !== null) {
            if (playing) {
                onSwitchPlay(false);
            }
            this.changeFrame(newFrame);
        }
    };

    private onPrevFrame = async (): Promise<void> => {
        if (this.moveToPrevReviewFrame()) {
            return;
        }

        const {
            frameNumber, jobInstance, playing, searchAnnotations,
            onSwitchPlay, showDeletedFrames, navigationType, searchChapters,
        } = this.props;
        const { startFrame } = jobInstance;

        const frameFrom = Math.max(jobInstance.startFrame, frameNumber - 1);
        const newFrame = await jobInstance.frames.search(
            { notDeleted: !showDeletedFrames },
            frameFrom,
            jobInstance.startFrame,
        );

        if (newFrame !== frameNumber && newFrame !== null && isAbleToChangeFrame(newFrame)) {
            if (playing) {
                onSwitchPlay(false);
            }

            if (navigationType === NavigationType.REGULAR) {
                this.changeFrame(newFrame);
            } else if (navigationType === NavigationType.FILTERED) {
                searchAnnotations(jobInstance, newFrame, startFrame);
            } else if (navigationType === NavigationType.CHAPTER) {
                searchChapters(jobInstance, newFrame, startFrame);
            } else {
                searchAnnotations(jobInstance, newFrame, startFrame, { isEmptyFrame: true });
            }
        }
    };

    private onNextFrame = async (): Promise<void> => {
        if (this.moveToNextReviewFrame()) {
            return;
        }

        const {
            frameNumber, jobInstance, playing, searchAnnotations, searchChapters,
            onSwitchPlay, showDeletedFrames, navigationType,
        } = this.props;
        const { stopFrame } = jobInstance;

        const frameFrom = Math.min(jobInstance.stopFrame, frameNumber + 1);
        const newFrame = await jobInstance.frames.search(
            { notDeleted: !showDeletedFrames },
            frameFrom,
            jobInstance.stopFrame,
        );
        if (newFrame !== frameNumber && newFrame !== null && isAbleToChangeFrame(newFrame)) {
            if (playing) {
                onSwitchPlay(false);
            }

            if (navigationType === NavigationType.REGULAR) {
                this.changeFrame(newFrame);
            } else if (navigationType === NavigationType.FILTERED) {
                searchAnnotations(jobInstance, newFrame, stopFrame);
            } else if (navigationType === NavigationType.CHAPTER) {
                searchChapters(jobInstance, newFrame, stopFrame);
            } else {
                searchAnnotations(jobInstance, newFrame, stopFrame, { isEmptyFrame: true });
            }
        }
    };

    private onForward = async (): Promise<void> => {
        if (this.moveToNextReviewFrame()) {
            return;
        }

        const {
            frameNumber, frameStep, jobInstance, playing,
            onSwitchPlay, showDeletedFrames,
        } = this.props;

        const newFrame = await jobInstance.frames.search(
            { notDeleted: !showDeletedFrames, offset: frameStep },
            Math.min(jobInstance.stopFrame, frameNumber + 1),
            jobInstance.stopFrame,
        );

        if (newFrame !== frameNumber && newFrame !== null) {
            if (playing) {
                onSwitchPlay(false);
            }
            this.changeFrame(newFrame);
        }
    };

    private onLastFrame = async (): Promise<void> => {
        const {
            frameNumber, jobInstance, playing,
            onSwitchPlay, showDeletedFrames,
        } = this.props;

        const reviewFrames = this.state.prelabelReviewFrames;
        if (reviewFrames !== null) {
            if (reviewFrames.length) {
                if (playing) {
                    onSwitchPlay(false);
                }
                this.changeFrame(reviewFrames[reviewFrames.length - 1]);
            }
            return;
        }

        const newFrame =
            await jobInstance.frames.search({ notDeleted: !showDeletedFrames }, jobInstance.stopFrame, frameNumber);
        if (newFrame !== frameNumber && newFrame !== null) {
            if (playing) {
                onSwitchPlay(false);
            }
            this.changeFrame(newFrame);
        }
    };

    private searchAnnotations = (direction: 'forward' | 'backward'): void => {
        if (direction === 'forward' && this.moveToNextReviewFrame()) {
            return;
        }
        if (direction === 'backward' && this.moveToPrevReviewFrame()) {
            return;
        }

        const {
            frameNumber, jobInstance, searchAnnotations,
        } = this.props;
        const { startFrame, stopFrame } = jobInstance;

        if (isAbleToChangeFrame()) {
            if (direction === 'forward' && frameNumber + 1 <= stopFrame) {
                searchAnnotations(jobInstance, frameNumber + 1, stopFrame);
            } else if (direction === 'backward' && frameNumber - 1 >= startFrame) {
                searchAnnotations(jobInstance, frameNumber - 1, startFrame);
            }
        }
    };

    private readonly searchChapters = (direction: 'forward' | 'backward'): void => {
        const {
            frameNumber, jobInstance, searchChapters,
        } = this.props;
        const { startFrame, stopFrame } = jobInstance;

        if (isAbleToChangeFrame()) {
            if (direction === 'forward' && frameNumber + 1 <= stopFrame) {
                searchChapters(jobInstance, frameNumber + 1, stopFrame);
            } else if (direction === 'backward' && frameNumber - 1 >= startFrame) {
                searchChapters(jobInstance, frameNumber - 1, startFrame);
            }
        }
    };

    private readonly selectChapter = async (id: number): Promise<void> => {
        const {
            chapters, playing, onSwitchPlay,
        } = this.props;

        const selectedChapter = chapters.find((chapter: Chapter) => chapter.id === id) ?? null;

        if (selectedChapter !== null) {
            if (playing) {
                onSwitchPlay(false);
            }
            this.changeFrame(selectedChapter.start);
        }
    };

    private onChangePlayerSliderValue = async (value: number): Promise<void> => {
        const {
            playing, onSwitchPlay, jobInstance, showDeletedFrames,
        } = this.props;

        const reviewFrames = this.state.prelabelReviewFrames;
        if (reviewFrames !== null) {
            if (playing) {
                onSwitchPlay(false);
            }
            if (reviewFrames.length) {
                this.changeFrame(this.nearestReviewFrame(reviewFrames, value));
            }
            return;
        }

        if (playing) {
            onSwitchPlay(false);
        }
        const newFrame = await jobInstance.frames.search(
            { notDeleted: !showDeletedFrames },
            Math.min(jobInstance.stopFrame, value),
            jobInstance.stopFrame,
        );
        if (newFrame !== null) {
            this.changeFrame(newFrame);
        }
    };

    private onChangePlayerInputValue = async (value: number): Promise<void> => {
        const {
            frameNumber, onSwitchPlay, playing, jobInstance, showDeletedFrames,
        } = this.props;

        const reviewFrames = this.state.prelabelReviewFrames;
        if (reviewFrames !== null) {
            if (playing) {
                onSwitchPlay(false);
            }
            if (reviewFrames.length) {
                const target = this.nearestReviewFrame(reviewFrames, Math.min(jobInstance.stopFrame, value));
                if (target !== frameNumber) {
                    this.changeFrame(target);
                }
            }
            return;
        }

        if (value !== frameNumber) {
            if (playing) {
                onSwitchPlay(false);
            }
            const newFrame = await jobInstance.frames.search(
                { notDeleted: !showDeletedFrames },
                Math.min(jobInstance.stopFrame, value),
                jobInstance.stopFrame,
            );
            if (newFrame !== null) {
                this.changeFrame(newFrame);
            }
        }
    };

    private onFinishDraw = (): void => {
        const { activeControl, canvasInstance } = this.props;
        finishDraw(canvasInstance, activeControl);
    };

    private onURLIconClick = (): void => {
        const { frameNumber } = this.props;
        const { origin, pathname } = window.location;
        const url = `${origin}${pathname}?frame=${frameNumber}`;

        toClipboard(url);
    };

    private onCopyFilenameIconClick = (): void => {
        const { frameFilename } = this.props;

        toClipboard(frameFilename);
    };

    private onDeleteFrame = (): void => {
        const { deleteFrame, frameNumber } = this.props;
        deleteFrame(frameNumber);
    };

    private onRestoreFrame = (): void => {
        const { restoreFrame, frameNumber } = this.props;
        restoreFrame(frameNumber);
    };

    private changeWorkspace = (workspace: Workspace): void => {
        const { changeWorkspace } = this.props;
        changeWorkspace(workspace);
        if (window.document.activeElement) {
            (window.document.activeElement as HTMLElement).blur();
        }
    };

    private readonly setHoveredChapter = (id: number | null): void => {
        const { setHoveredChapter } = this.props;
        setHoveredChapter(id);
    };

    private beforeUnloadCallback = (event: BeforeUnloadEvent): string | undefined => {
        const { jobInstance, forceExit, setForceExitAnnotationFlag } = this.props;
        const { frameNumber } = this.props;

        writeLatestFrame(jobInstance.id, frameNumber);
        if (jobHasUnsavedChanges(jobInstance) && !forceExit) {
            const confirmationMessage = 'You have unsaved changes, please confirm leaving this page.';

            // eslint-disable-next-line no-param-reassign
            event.returnValue = confirmationMessage;
            return confirmationMessage;
        }

        if (forceExit) {
            setForceExitAnnotationFlag(false);
        }
        return undefined;
    };

    private autoSave(): void {
        const { autoSave, saving, onSaveAnnotation } = this.props;

        if (autoSave && !saving) {
            onSaveAnnotation();
        }
    }

    private changeFrame(frame: number): void {
        const { onChangeFrame } = this.props;
        if (isAbleToChangeFrame(frame)) {
            onChangeFrame(frame);
        }
    }

    public render(): JSX.Element {
        const {
            playing,
            saving,
            chapters,
            hoveredChapter,
            jobInstance,
            jobInstance: { startFrame, stopFrame },
            frameNumber,
            frameFilename,
            frameIsDeleted,
            undoAction,
            redoAction,
            canvasUndoAction,
            canvasRedoAction,
            canvasHistorySource,
            workspace,
            keyMap,
            ranges,
            normalizedKeyMap,
            activeControl,
            rectDrawingMethod,
            annotationFilters,
            initialOpenGuide,
            navigationType,
            switchNavigationBlocked,
            setNavigationType,
            switchShowSearchPallet,
            showSearchFrameByName,
        } = this.props;
        const maskHistoryMode = [ActiveControl.DRAW_MASK, ActiveControl.EDIT].includes(activeControl);
        const maskHistory = canvasHistorySource === CanvasHistorySource.MASK;
        let availableUndoAction = maskHistoryMode ? undefined : undoAction;
        let availableRedoAction = maskHistoryMode ? undefined : redoAction;
        if (maskHistoryMode && maskHistory) {
            availableUndoAction = canvasUndoAction;
            availableRedoAction = canvasRedoAction;
        }

        const { prelabelReviewFrames } = this.state;
        const prelabelReview = prelabelReviewFrames !== null;
        let prelabelReviewPosition: number | null = null;
        if (prelabelReviewFrames !== null && prelabelReviewFrames.length) {
            const position = this.findReviewIndexAtOrAfter(prelabelReviewFrames, frameNumber);
            if (position < prelabelReviewFrames.length && prelabelReviewFrames[position] === frameNumber) {
                prelabelReviewPosition = position + 1;
            }
        }

        return (
            <AnnotationTopBarComponent
                prelabelReview={prelabelReview}
                prelabelReviewPosition={prelabelReviewPosition}
                prelabelReviewTotal={prelabelReviewFrames?.length ?? 0}
                onExitPrelabelReview={this.exitPrelabelReview}
                onMarkPrelabelReviewed={this.onMarkPrelabelReviewed}
                showStatistics={this.showStatistics}
                showFilters={this.showFilters}
                onSwitchPlay={this.onSwitchPlay}
                onPrevFrame={this.onPrevFrame}
                onNextFrame={this.onNextFrame}
                onForward={this.onForward}
                onBackward={this.onBackward}
                onFirstFrame={this.onFirstFrame}
                onLastFrame={this.onLastFrame}
                onSearchAnnotations={this.searchAnnotations}
                onSearchChapters={this.searchChapters}
                onSelectChapter={this.selectChapter}
                setHoveredChapter={this.setHoveredChapter}
                setNavigationType={setNavigationType}
                onSliderChange={this.onChangePlayerSliderValue}
                onInputChange={this.onChangePlayerInputValue}
                onURLIconClick={this.onURLIconClick}
                onCopyFilenameIconClick={this.onCopyFilenameIconClick}
                onDeleteFrame={this.onDeleteFrame}
                onRestoreFrame={this.onRestoreFrame}
                changeWorkspace={this.changeWorkspace}
                switchShowSearchPallet={switchShowSearchPallet}
                showSearchFrameByName={showSearchFrameByName}
                switchNavigationBlocked={switchNavigationBlocked}
                keyMap={keyMap}
                workspace={workspace}
                playing={playing}
                chapters={chapters}
                hoveredChapter={hoveredChapter}
                saving={saving}
                ranges={ranges}
                startFrame={startFrame}
                stopFrame={stopFrame}
                frameNumber={frameNumber}
                frameFilename={frameFilename}
                frameDeleted={frameIsDeleted}
                inputFrameRef={this.inputFrameRef}
                undoAction={availableUndoAction}
                redoAction={availableRedoAction}
                undoShortcut={normalizedKeyMap.UNDO}
                redoShortcut={normalizedKeyMap.REDO}
                drawShortcut={normalizedKeyMap.SWITCH_DRAW_MODE_STANDARD_CONTROLS}
                playPauseShortcut={normalizedKeyMap.PLAY_PAUSE}
                deleteFrameShortcut={normalizedKeyMap.DELETE_FRAME}
                nextFrameShortcut={normalizedKeyMap.NEXT_FRAME}
                previousFrameShortcut={normalizedKeyMap.PREV_FRAME}
                forwardShortcut={normalizedKeyMap.FORWARD_FRAME}
                backwardShortcut={normalizedKeyMap.BACKWARD_FRAME}
                navigationType={navigationType}
                focusFrameInputShortcut={normalizedKeyMap.FOCUS_INPUT_FRAME}
                searchFrameByNameShortcut={normalizedKeyMap.SEARCH_FRAME_BY_NAME}
                annotationFilters={annotationFilters}
                initialOpenGuide={initialOpenGuide}
                onUndoClick={this.undo}
                onRedoClick={this.redo}
                onFinishDraw={this.onFinishDraw}
                jobInstance={jobInstance}
                activeControl={activeControl}
                rectDrawingMethod={rectDrawingMethod}
            />
        );
    }
}

export default withRouter(connect(mapStateToProps, mapDispatchToProps)(AnnotationTopBarContainer));
