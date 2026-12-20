#include <cstdio>

void add(int& total, const int* item) {
    total += *item;
}

int main() {
    int prices[] = {12, 8, 15};
    int sum = 0;
    int& alias = sum;
    int* cursor = &prices[0];
    int* spare = nullptr;

    add(alias, cursor);
    ++cursor;
    add(alias, cursor);
    spare = &sum;
    std::printf("Total: %d\n", *spare);
    return 0;
}
