#include <cstdio>

int fib(int n) {
    if (n < 2)
        return n;
    else {
        int left = fib(n - 1);
        int right = fib(n - 2);
        return left + right;
    }
}

int main() {
    int result = fib(4);
    std::printf("fib(4) = %d\n", result);
    return 0;
}
