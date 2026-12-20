#include <cstdio>

int main() {
    int a[] = {2, 5, 8, 12, 16, 23, 38};
    int target = 23;
    int low = 0, high = 6;
    while (low <= high) {
        int mid = low + (high - low) / 2;
        if (a[mid] == target) {
            std::printf("Found at index %d\n", mid);
            return 0;
        }
        if (a[mid] < target)
            low = mid + 1;
        else
            high = mid - 1;
    }
    return 1;
}
