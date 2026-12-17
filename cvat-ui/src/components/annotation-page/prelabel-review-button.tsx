// Copyright (C) 2026
// SPDX-License-Identifier: MIT

import React, { useState } from 'react';
import { Button, Tooltip, message } from 'antd';
import { FilterOutlined } from '@ant-design/icons';

interface Props {
    jobId: number;
    frameNumber: number;
    stopFrame: number;
    changeFrame(frame: number): void;
}

interface ReviewItem {
    frame_index: number;
}

interface ReviewResponse {
    frames: ReviewItem[];
    review_count?: number;
    auto_shapes?: number;
}

export default function PrelabelReviewButton(props: Props): JSX.Element {
    const { jobId, frameNumber, stopFrame, changeFrame } = props;
    const [loading, setLoading] = useState(false);

    const filterFrames = async (): Promise<void> => {
        if (loading) return;
        setLoading(true);
        try {
            const response = await fetch(`/api/jobs/${jobId}/prelabel-review/frames`, {
                credentials: 'same-origin',
            });

            if (!response.ok) {
                throw new Error('Không tải được danh sách ảnh cần review');
            }

            const data = await response.json() as ReviewResponse;
            const frames = data.frames
                .map((item) => item.frame_index)
                .filter((frame) => frame >= 0 && frame <= stopFrame);

            if (!frames.length) {
                const autoShapes = data.auto_shapes ?? 0;
                if (!autoShapes) {
                    message.warning('Job chưa có prelabel annotations. Hãy tạo task kèm file JSON prelabel.');
                } else {
                    message.info(`Có ${autoShapes} prelabel nhưng không có box bất thường cần review.`);
                }
                return;
            }

            const next = frames.find((frame) => frame > frameNumber) ?? frames[0];
            changeFrame(next);
            message.success(`Đã lọc ${frames.length} ảnh cần review`);
        } catch (error) {
            message.error(error instanceof Error ? error.message : 'Lỗi lọc ảnh review');
        } finally {
            setLoading(false);
        }
    };

    return (
        <Tooltip title='Lọc ảnh cần review'>
            <Button
                type='default'
                icon={<FilterOutlined />}
                onClick={filterFrames}
                className='cvat-prelabel-review-button'
            >
                Lọc ảnh review
            </Button>
        </Tooltip>
    );
}
