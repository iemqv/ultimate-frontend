// Content hashes (see treeHash) of copies installed by releases that wrote no version marker.
// An installed copy with one of these hashes is untouched, so update may replace it without --force.
// 0.6.0 through 0.7.2 shipped identical skill content.
export const LEGACY_HASHES = {
  '5730c3bbdb6565cb3386d3981f5a6c985d7d924cb68043fd4bdcb4e0fccf7b48': '0.7.2',
};
